import lighthouse, { generateReport, snapshot, type Flags } from "lighthouse";
import { browserPool } from "../browser/browser-pool.js";
import { scoreArticleContent } from "../content/scorer.js";
import { normalizeTargetUrl } from "../crawl/url-utils.js";
import { normalizeLhrToAuditOutput } from "../normalizer/lhr-normalizer.js";
import {
  collectRenderedPageSnapshot,
  mergeCustomEvaluationsIntoLhr,
  prefetchSeoProNetworkData,
  runSeoProChecks,
} from "../plugins/seo-pro/index.js";
import {
  SeoAuditInputSchema,
  SeoAuditOutputSchema,
  type SeoAuditInput,
  type SeoAuditOutput,
} from "../schemas/audit.schema.js";
import { buildLighthouseConfig } from "./config.js";
import { createAuditId, saveAuditArtifacts } from "./store.js";

function assertSupportedUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported URL protocol "${parsed.protocol}". Use http:// or https://.`
    );
  }
  return parsed;
}

export async function runSeoLighthouseAudit(
  rawInput: SeoAuditInput,
  options?: { onProgress?: (message: string) => void }
): Promise<SeoAuditOutput> {
  const input = SeoAuditInputSchema.parse({
    ...rawInput,
    url: normalizeTargetUrl(rawInput.url),
  });
  assertSupportedUrl(input.url);

  const startedAt = Date.now();
  const auditId = createAuditId();
  const config = buildLighthouseConfig(input.device, input.categories);
  const flags: Flags = {
    logLevel: "error",
    output: ["json", "html"],
  };

  // Run Chromium/Lighthouse AND Raw HTML + /llms.txt + /robots.txt prefetch in PARALLEL
  options?.onProgress?.(`Running Lighthouse 13 & prefetching ${input.url}`);
  const [{ runnerResult, rendered }, prefetched] = await Promise.all([
    browserPool.withIsolatedPage(async (page) => {
      let lhRes;
      if (input.mode === "snapshot") {
        await page.goto(input.url, {
          waitUntil: "networkidle2",
          timeout: 30_000,
        });
        lhRes = await snapshot(page, { config, flags });
      } else {
        lhRes = await lighthouse(input.url, flags, config, page);
      }

      const snap = await collectRenderedPageSnapshot(page);
      return { runnerResult: lhRes, rendered: snap };
    }),
    prefetchSeoProNetworkData({
      url: input.url,
      categories: input.categories,
      noCache: input.noCache,
    }),
  ]);

  if (!runnerResult?.lhr) {
    throw new Error("Lighthouse finished without producing an LHR payload.");
  }

  options?.onProgress?.("Running SEO Pro checks (SSR, Schema, Media, AI/GEO)");
  const seoPro = await runSeoProChecks({
    url: input.url,
    device: input.device,
    categories: input.categories,
    rendered,
    prefetched,
    noCache: input.noCache,
  });
  mergeCustomEvaluationsIntoLhr(runnerResult.lhr, seoPro.evaluations);

  options?.onProgress?.("Normalizing audit report & saving artifacts");
  // Re-render HTML report from the merged LHR so ssr-parity, onpage-rich, and ai-geo appear in report.html
  let htmlReport = Array.isArray(runnerResult.report)
    ? runnerResult.report[1]
    : undefined;
  if (input.saveReport) {
    try {
      const renderedHtml = generateReport(runnerResult.lhr, "html");
      if (typeof renderedHtml === "string" && renderedHtml.length > 0) {
        htmlReport = renderedHtml;
      }
    } catch {
      // Fall back to Lighthouse's original HTML report if custom LHR rendering fails
    }
  }

  const artifacts = input.saveReport
    ? await saveAuditArtifacts(
        auditId,
        runnerResult.lhr,
        htmlReport,
        input.outputDir
      )
    : undefined;

  const output = normalizeLhrToAuditOutput({
    auditId,
    lhr: runnerResult.lhr,
    input,
    durationMs: Date.now() - startedAt,
    httpStatus: seoPro.httpStatus,
    redirectHops: seoPro.redirectHops,
    siteType: seoPro.siteType,
    artifacts,
  });

  if (input.keyword?.trim()) {
    options?.onProgress?.(`Scoring page content for keyword "${input.keyword.trim()}"`);
    const bodyContent =
      prefetched.rawTrace.html ||
      `<h1>${rendered.h1Text ?? ""}</h1>`;
    const contentScore = scoreArticleContent({
      keyword: input.keyword.trim(),
      lang: input.lang ?? "vi",
      title: rendered.title ?? "",
      metaDescription: rendered.metaDescription ?? "",
      content: bodyContent,
      jsonLd: rendered.jsonLdScripts[0]?.raw,
    });
    return SeoAuditOutputSchema.parse({ ...output, contentScore });
  }

  return SeoAuditOutputSchema.parse(output);
}
