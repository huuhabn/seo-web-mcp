import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { CDPSession } from "puppeteer";
import { browserPool } from "../browser/browser-pool.js";
import { normalizeTargetUrl } from "../crawl/url-utils.js";
import { getDefaultDataDir } from "../lighthouse/store.js";
import {
  extractSemanticClasses,
  sanitizeSnippet,
} from "../normalizer/selector-utils.js";
import {
  CwvTraceInputSchema,
  CwvTraceOutputSchema,
  type CwvTraceInput,
  type CwvTraceOutput,
} from "../schemas/extended.schema.js";
import { fetchCruxFieldData } from "./crux.js";

const NETWORK_PRESETS = {
  none: {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  },
  "fast-4g": {
    offline: false,
    latency: 40,
    downloadThroughput: (10 * 1024 * 1024) / 8,
    uploadThroughput: (3 * 1024 * 1024) / 8,
  },
  "slow-4g": {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  },
} as const;

interface InPageMetricsDump {
  ttfbMs: number | null;
  fcpMs: number | null;
  lcp: {
    startTime: number;
    url: string;
    tag: string;
    selector: string;
    snippet: string;
    loadingAttr: string | null;
    fetchPriorityAttr: string | null;
    resourceStartTime: number | null;
    resourceResponseEnd: number | null;
  } | null;
  clsValue: number;
  clsEntries: Array<{
    value: number;
    startTime: number;
    shiftedNodes: Array<{
      selector: string;
      snippet: string;
      dx: number;
      dy: number;
    }>;
  }>;
  interactions: Array<{
    eventName: string;
    selector: string;
    durationMs: number;
    inputDelayMs: number;
    processingDurationMs: number;
    presentationDelayMs: number;
  }>;
  longTasksCount: number;
  tbtApproxMs: number;
  renderBlocking: Array<{
    url: string;
    initiatorType: string;
    durationMs: number;
    transferSizeKb: number;
  }>;
}

function rateMetric(
  value: number | null,
  good: number,
  poor: number
): "good" | "needs-improvement" | "poor" | "unknown" {
  if (value === null) return "unknown";
  if (value <= good) return "good";
  if (value <= poor) return "needs-improvement";
  return "poor";
}

function buildLcpFixHint(
  bottleneck: "ttfb" | "load-delay" | "load-duration" | "render-delay",
  loadingAttr: string | null,
  fetchPriorityAttr: string | null,
  isImage: boolean
): string {
  if (isImage && loadingAttr === "lazy") {
    return 'LCP image has loading="lazy" which delays discovery. Remove loading="lazy" and add fetchpriority="high".';
  }
  switch (bottleneck) {
    case "ttfb":
      return "TTFB dominates LCP. Optimize SSR/CDN caching, slow database queries, or redirect hops before first byte.";
    case "load-delay":
      return isImage && fetchPriorityAttr !== "high"
        ? 'LCP resource is discovered late. Render the <img> directly in SSR HTML, add fetchpriority="high", or preload it in <head>.'
        : "LCP resource starts loading late after TTFB. Avoid client-side JS injection for the LCP element.";
    case "load-duration":
      return "LCP asset download is slow. Compress images to WebP/AVIF, use responsive srcset/sizes, and serve via CDN.";
    case "render-delay":
      return "LCP resource finished downloading but rendering is blocked. Remove render-blocking CSS/JS and avoid heavy hydration or initial opacity:0 animations.";
  }
}

function buildInpFixHint(
  bottleneck: "input-delay" | "processing-duration" | "presentation-delay"
): string {
  switch (bottleneck) {
    case "input-delay":
      return "Main thread is busy when user interacts. Break up long hydration/init tasks with setTimeout/scheduler.yield() and defer heavy third-party scripts.";
    case "processing-duration":
      return "Event handler JS execution is slow. Memoize expensive renders, debounce input handlers, and avoid synchronous layout thrashing inside click/input callbacks.";
    case "presentation-delay":
      return "Browser paint after JS execution is slow. Reduce DOM size (<1500 nodes), use content-visibility: auto, and avoid expensive CSS recalculations on interaction.";
  }
}

async function stopTracingAndCollect(cdp: CDPSession): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("CDP Tracing.tracingComplete timed out")),
      10_000
    );
    cdp.once("Tracing.tracingComplete", () => {
      clearTimeout(timer);
      resolve();
    });
    cdp.send("Tracing.end").catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export async function runSeoCwvTrace(
  rawInput: CwvTraceInput
): Promise<CwvTraceOutput> {
  const input = CwvTraceInputSchema.parse({
    ...rawInput,
    url: normalizeTargetUrl(rawInput.url),
  });

  const traceChunks: unknown[] = [];

  const dump = await browserPool.withIsolatedPage(async (page) => {
    const isMobile = input.device === "mobile";
    await page.setViewport(
      isMobile
        ? {
            width: 412,
            height: 823,
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
          }
        : { width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false }
    );

    const cdp = await page.createCDPSession();
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send(
      "Network.emulateNetworkConditions",
      NETWORK_PRESETS[input.networkThrottle]
    );
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: input.cpuSlowdown,
    });

    await page.evaluateOnNewDocument(() => {
      const buildSelector = (el: Element | null): string => {
        if (!el) return "unknown";
        const parts: string[] = [];
        let cur: Element | null = el;
        while (cur && cur.nodeType === 1 && parts.length < 5) {
          let seg = cur.tagName.toLowerCase();
          const testId = cur.getAttribute("data-testid");
          if (testId) {
            parts.unshift(`${seg}[data-testid="${testId}"]`);
            break;
          }
          if (cur.id) {
            parts.unshift(`${seg}#${cur.id}`);
            break;
          }
          const cls = Array.from(cur.classList).slice(0, 3).join(".");
          if (cls) seg += `.${cls}`;
          parts.unshift(seg);
          cur = cur.parentElement;
        }
        return parts.join(" > ");
      };

      const state = {
        lcpEntry: null as Record<string, unknown> | null,
        clsRawEntries: [] as Array<{
          value: number;
          startTime: number;
          shiftedNodes: Array<{
            selector: string;
            snippet: string;
            dx: number;
            dy: number;
          }>;
        }>,
        interactions: [] as Array<{
          eventName: string;
          selector: string;
          durationMs: number;
          inputDelayMs: number;
          processingDurationMs: number;
          presentationDelayMs: number;
        }>,
        longTasks: [] as number[],
      };

      (window as unknown as Record<string, unknown>).__SEO_CWV__ = state;

      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        const last = entries[entries.length - 1] as unknown as {
          startTime: number;
          url?: string;
          element?: Element | null;
        };
        if (!last) return;
        const el = last.element ?? null;
        state.lcpEntry = {
          startTime: last.startTime,
          url: last.url || "",
          tag: el ? el.tagName.toLowerCase() : "unknown",
          selector: buildSelector(el),
          snippet: el ? el.outerHTML.slice(0, 300) : "",
          loadingAttr: el ? el.getAttribute("loading") : null,
          fetchPriorityAttr: el ? el.getAttribute("fetchpriority") : null,
        };
      }).observe({ type: "largest-contentful-paint", buffered: true });

      new PerformanceObserver((list) => {
        for (const raw of list.getEntries()) {
          const entry = raw as unknown as {
            value: number;
            startTime: number;
            hadRecentInput: boolean;
            sources?: Array<{
              node?: Element | null;
              previousRect: DOMRectReadOnly;
              currentRect: DOMRectReadOnly;
            }>;
          };
          if (entry.hadRecentInput || entry.value <= 0) continue;
          const shiftedNodes = (entry.sources ?? [])
            .filter((s) => s.node && s.node.nodeType === 1)
            .slice(0, 3)
            .map((s) => ({
              selector: buildSelector(s.node!),
              snippet: s.node!.outerHTML.slice(0, 260),
              dx: Math.round(s.currentRect.x - s.previousRect.x),
              dy: Math.round(s.currentRect.y - s.previousRect.y),
            }));

          state.clsRawEntries.push({
            value: entry.value,
            startTime: entry.startTime,
            shiftedNodes,
          });
        }
      }).observe({ type: "layout-shift", buffered: true });

      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push(entry.duration);
        }
      }).observe({ type: "longtask", buffered: true });

      try {
        new PerformanceObserver((list) => {
          for (const raw of list.getEntries()) {
            const evt = raw as unknown as {
              name: string;
              duration: number;
              startTime: number;
              processingStart: number;
              processingEnd: number;
              interactionId?: number;
              target?: Element | null;
            };
            if (!evt.interactionId || evt.interactionId <= 0) continue;
            const inputDelayMs = Math.max(0, Math.round(evt.processingStart - evt.startTime));
            const processingDurationMs = Math.max(0, Math.round(evt.processingEnd - evt.processingStart));
            const presentationDelayMs = Math.max(
              0,
              Math.round(evt.duration - (evt.processingEnd - evt.startTime))
            );
            state.interactions.push({
              eventName: evt.name,
              selector: buildSelector(evt.target ?? null),
              durationMs: Math.round(evt.duration),
              inputDelayMs,
              processingDurationMs,
              presentationDelayMs,
            });
          }
        }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
      } catch {
        // Event Timing API not supported in older runtimes
      }
    });

    if (input.saveTrace) {
      cdp.on("Tracing.dataCollected", (evt: { value: unknown[] }) => {
        traceChunks.push(...evt.value);
      });
      await cdp.send("Tracing.start", {
        categories: [
          "devtools.timeline",
          "loading",
          "blink.user_timing",
          "disabled-by-default-devtools.timeline",
        ].join(","),
      });
    }

    await page.goto(input.url, { waitUntil: "networkidle2", timeout: 45_000 });
    // Smart settle: resolve as soon as LCP is captured & 400ms pass without new layout shifts (max 1000ms)
    await page
      .waitForFunction(
        () => {
          const st = (window as unknown as {
            __SEO_CWV__?: {
              lcpEntry: unknown;
              clsRawEntries: Array<{ startTime: number }>;
            };
          }).__SEO_CWV__;
          if (!st?.lcpEntry) return false;
          const lastShift = st.clsRawEntries[st.clsRawEntries.length - 1]?.startTime ?? 0;
          return performance.now() - lastShift >= 400;
        },
        { timeout: 1_000, polling: 100 }
      )
      .catch(() => undefined);

    if (input.measureInp) {
      // Safely interact with up to 3 non-navigating controls (tabs, summaries, toggles, search inputs)
      const targets = await page.evaluate(() => {
        const candidates = Array.from(
          document.querySelectorAll(
            'button:not([type="submit"]):not([disabled]), [role="tab"], summary, [aria-expanded], input[type="search"], input[type="text"]'
          )
        );
        const picked: Array<{ index: number; isInput: boolean }> = [];
        candidates.forEach((el, idx) => {
          if (picked.length >= 3) return;
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4) return;
          if (el.closest("a[href]")) return;
          picked.push({
            index: idx,
            isInput: el.tagName.toLowerCase() === "input",
          });
        });
        return picked;
      });

      const handles = await page.$$(
        'button:not([type="submit"]):not([disabled]), [role="tab"], summary, [aria-expanded], input[type="search"], input[type="text"]'
      );
      for (const t of targets) {
        const handle = handles[t.index];
        if (!handle) continue;
        try {
          if (t.isInput) {
            await handle.click();
            await page.keyboard.type("a");
          } else {
            await handle.click();
          }
          await new Promise((r) => setTimeout(r, 120));
        } catch {
          // Ignore detached or non-clickable elements
        }
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    if (input.saveTrace) {
      await stopTracingAndCollect(cdp);
    }

    const metrics = await page.evaluate((): InPageMetricsDump => {
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      const fcp = performance
        .getEntriesByType("paint")
        .find((p) => p.name === "first-contentful-paint");

      const state = (
        window as unknown as {
          __SEO_CWV__: {
            lcpEntry: {
              startTime: number;
              url: string;
              tag: string;
              selector: string;
              snippet: string;
              loadingAttr: string | null;
              fetchPriorityAttr: string | null;
            } | null;
            clsRawEntries: Array<{
              value: number;
              startTime: number;
              shiftedNodes: Array<{
                selector: string;
                snippet: string;
                dx: number;
                dy: number;
              }>;
            }>;
            interactions: Array<{
              eventName: string;
              selector: string;
              durationMs: number;
              inputDelayMs: number;
              processingDurationMs: number;
              presentationDelayMs: number;
            }>;
            longTasks: number[];
          };
        }
      ).__SEO_CWV__;

      const resources = performance.getEntriesByType(
        "resource"
      ) as PerformanceResourceTiming[];

      let lcpOut: InPageMetricsDump["lcp"] = null;
      if (state.lcpEntry) {
        const matchedRes = state.lcpEntry.url
          ? resources.find((r) => r.name === state.lcpEntry!.url)
          : undefined;
        lcpOut = {
          ...state.lcpEntry,
          resourceStartTime: matchedRes ? matchedRes.startTime : null,
          resourceResponseEnd: matchedRes ? matchedRes.responseEnd : null,
        };
      }

      let maxSessionCls = 0;
      let sessionValue = 0;
      let sessionStart = 0;
      let prevTime = 0;
      for (const e of state.clsRawEntries) {
        if (
          sessionValue > 0 &&
          (e.startTime - prevTime > 1000 || e.startTime - sessionStart > 5000)
        ) {
          maxSessionCls = Math.max(maxSessionCls, sessionValue);
          sessionValue = 0;
        }
        if (sessionValue === 0) sessionStart = e.startTime;
        sessionValue += e.value;
        prevTime = e.startTime;
      }
      maxSessionCls = Math.max(maxSessionCls, sessionValue);

      const renderBlocking = resources
        .filter(
          (r) =>
            (r as PerformanceResourceTiming & { renderBlockingStatus?: string })
              .renderBlockingStatus === "blocking"
        )
        .map((r) => ({
          url: r.name,
          initiatorType: r.initiatorType,
          durationMs: Math.round(r.duration),
          transferSizeKb: Math.round((r.transferSize / 1024) * 10) / 10,
        }))
        .sort((a, b) => b.durationMs - a.durationMs)
        .slice(0, 8);

      const tbtApproxMs = Math.round(
        state.longTasks.reduce((sum, d) => sum + Math.max(0, d - 50), 0)
      );

      return {
        ttfbMs: nav ? Math.round(nav.responseStart) : null,
        fcpMs: fcp ? Math.round(fcp.startTime) : null,
        lcp: lcpOut,
        clsValue: Math.round(maxSessionCls * 1000) / 1000,
        clsEntries: state.clsRawEntries,
        interactions: state.interactions,
        longTasksCount: state.longTasks.length,
        tbtApproxMs,
        renderBlocking,
      };
    });

    await cdp.detach().catch(() => undefined);
    return metrics;
  });

  let lcpBreakdown: CwvTraceOutput["lcpBreakdown"] = null;
  const lcpMs = dump.lcp ? Math.round(dump.lcp.startTime) : null;

  if (dump.lcp && lcpMs !== null) {
    const ttfb = Math.max(0, dump.ttfbMs ?? 0);
    const hasResource =
      dump.lcp.resourceStartTime !== null &&
      dump.lcp.resourceResponseEnd !== null;

    const loadDelay = hasResource
      ? Math.max(0, Math.round(dump.lcp.resourceStartTime! - ttfb))
      : 0;
    const loadDuration = hasResource
      ? Math.max(
          0,
          Math.round(dump.lcp.resourceResponseEnd! - dump.lcp.resourceStartTime!)
        )
      : 0;
    const renderDelay = hasResource
      ? Math.max(
          0,
          Math.round(dump.lcp.startTime - dump.lcp.resourceResponseEnd!)
        )
      : Math.max(0, Math.round(dump.lcp.startTime - ttfb));

    const phases = [
      { key: "ttfb" as const, val: ttfb },
      { key: "load-delay" as const, val: loadDelay },
      { key: "load-duration" as const, val: loadDuration },
      { key: "render-delay" as const, val: renderDelay },
    ].sort((a, b) => b.val - a.val);

    const bottleneckPhase = phases[0].key;
    const isImage = dump.lcp.tag === "img" || Boolean(dump.lcp.url);
    const semClasses = extractSemanticClasses(dump.lcp.selector);

    lcpBreakdown = {
      element: {
        tag: dump.lcp.tag,
        selector: dump.lcp.selector,
        snippet: sanitizeSnippet(dump.lcp.snippet),
        ...(semClasses.length > 0 ? { semanticClasses: semClasses } : {}),
        ...(dump.lcp.url ? { resourceUrl: dump.lcp.url } : {}),
        loadingAttr: dump.lcp.loadingAttr,
        fetchPriorityAttr: dump.lcp.fetchPriorityAttr,
      },
      subpartsMs: { ttfb, loadDelay, loadDuration, renderDelay },
      bottleneckPhase,
      fixHint: buildLcpFixHint(
        bottleneckPhase,
        dump.lcp.loadingAttr,
        dump.lcp.fetchPriorityAttr,
        isImage
      ),
    };
  }

  const clsCulprits: CwvTraceOutput["clsCulprits"] = dump.clsEntries
    .sort((a, b) => b.value - a.value)
    .slice(0, 5)
    .map((e) => ({
      scoreContribution: Math.round(e.value * 1000) / 1000,
      startTimeMs: Math.round(e.startTime),
      shiftedNodes: e.shiftedNodes.map((n) => {
        const sem = extractSemanticClasses(n.selector);
        return {
          selector: n.selector,
          snippet: sanitizeSnippet(n.snippet, 150),
          ...(sem.length > 0 ? { semanticClasses: sem } : {}),
          shiftDeltaPx: { dx: n.dx, dy: n.dy },
        };
      }),
    }));

  let traceArtifactPath: string | undefined;
  if (input.saveTrace && traceChunks.length > 0) {
    const dir = input.outputDir ?? path.join(getDefaultDataDir(), "traces");
    await fs.mkdir(dir, { recursive: true });
    traceArtifactPath = path.join(
      dir,
      `trace_${Date.now()}_${crypto.randomBytes(2).toString("hex")}.json`
    );
    await fs.writeFile(
      traceArtifactPath,
      JSON.stringify({ traceEvents: traceChunks }),
      "utf-8"
    );
  }

  const cruxFieldData = input.includeCrux
    ? await fetchCruxFieldData(input.url, input.device)
    : undefined;

  let inpMs: number | null | undefined;
  let inpBreakdown: CwvTraceOutput["inpBreakdown"] | undefined;

  if (input.measureInp) {
    const sorted = [...dump.interactions].sort(
      (a, b) => b.durationMs - a.durationMs
    );
    const worst = sorted[0] ?? null;
    inpMs = worst ? worst.durationMs : null;

    if (worst) {
      const phases = [
        { key: "input-delay" as const, val: worst.inputDelayMs },
        { key: "processing-duration" as const, val: worst.processingDurationMs },
        { key: "presentation-delay" as const, val: worst.presentationDelayMs },
      ].sort((a, b) => b.val - a.val);
      const bottleneckPhase = phases[0].key;
      inpBreakdown = {
        interactionsTested: sorted.length,
        worstInteraction: {
          eventName: worst.eventName,
          selector: worst.selector,
          durationMs: worst.durationMs,
          subpartsMs: {
            inputDelay: worst.inputDelayMs,
            processingDuration: worst.processingDurationMs,
            presentationDelay: worst.presentationDelayMs,
          },
          bottleneckPhase,
          fixHint: buildInpFixHint(bottleneckPhase),
        },
      };
    } else {
      inpBreakdown = { interactionsTested: 0, worstInteraction: null };
    }
  }

  const output: CwvTraceOutput = {
    url: input.url,
    device: input.device,
    throttling: {
      network: input.networkThrottle,
      cpuSlowdown: input.cpuSlowdown,
    },
    labMetrics: {
      ttfbMs: dump.ttfbMs,
      fcpMs: dump.fcpMs,
      lcpMs,
      cls: dump.clsValue,
      ...(input.measureInp ? { inpMs: inpMs ?? null } : {}),
      longTasksCount: dump.longTasksCount,
      tbtApproxMs: dump.tbtApproxMs,
      ratings: {
        ttfb: rateMetric(dump.ttfbMs, 800, 1800),
        lcp: rateMetric(lcpMs, 2500, 4000),
        cls: rateMetric(dump.clsValue, 0.1, 0.25),
        ...(input.measureInp ? { inp: rateMetric(inpMs ?? null, 200, 500) } : {}),
      },
    },
    lcpBreakdown,
    ...(inpBreakdown !== undefined ? { inpBreakdown } : {}),
    clsCulprits,
    renderBlockingResources: dump.renderBlocking,
    ...(cruxFieldData !== undefined ? { cruxFieldData } : {}),
    ...(traceArtifactPath ? { traceArtifactPath } : {}),
  };

  return CwvTraceOutputSchema.parse(output);
}
