import { DEFAULT_USER_AGENT } from "../../crawl/url-utils.js";
import {
  originTextCache,
  type CachedTextResponse,
} from "../../utils/http-cache.js";
import type {
  CustomAuditEntry,
  CustomCategoryEvaluation,
  RenderedPageSnapshot,
} from "./types.js";

export const AI_SEARCH_BOTS = ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"];
export const AI_USER_BOTS = ["ChatGPT-User", "Claude-User", "Perplexity-User"];
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended"];

export async function fetchCachedOriginText(
  url: string,
  accept: string,
  noCache = false
): Promise<CachedTextResponse> {
  return originTextCache.getOrFetch(
    url,
    async () => {
      try {
        const res = await fetch(url, {
          headers: { "User-Agent": DEFAULT_USER_AGENT, Accept: accept },
          signal: AbortSignal.timeout(4_000),
        });
        const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
        if (!res.ok) {
          await res.body?.cancel().catch(() => undefined);
          return { ok: false, status: res.status, contentType, body: null };
        }
        const body = await res.text();
        return { ok: true, status: res.status, contentType, body };
      } catch (err) {
        return {
          ok: false,
          status: null,
          contentType: "",
          body: null,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    { bypassCache: noCache }
  );
}

/**
 * Checks whether a given User-agent is blocked globally ("Disallow: /") in robots.txt.
 * Respects exact agent-group precedence before falling back to wildcard "*".
 */
export function isBotBlockedByRobots(robotsTxt: string, botName: string): boolean {
  const blocks: Array<{ agents: string[]; disallows: string[]; allows: string[] }> = [];
  let current: { agents: string[]; disallows: string[]; allows: string[] } | null =
    null;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) {
      current = null;
      continue;
    }
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (!current || current.disallows.length > 0 || current.allows.length > 0) {
        current = { agents: [], disallows: [], allows: [] };
        blocks.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if (current && key === "disallow") {
      current.disallows.push(val);
    } else if (current && key === "allow") {
      current.allows.push(val);
    }
  }

  const target = botName.toLowerCase();
  const specific = blocks.filter((b) => b.agents.includes(target));
  const applicable =
    specific.length > 0
      ? specific
      : blocks.filter((b) => b.agents.includes("*"));

  for (const b of applicable) {
    const hasRootDisallow = b.disallows.includes("/");
    const hasRootAllow = b.allows.includes("/");
    if (hasRootDisallow && !hasRootAllow) return true;
  }
  return false;
}

export function extractContentSignals(robotsTxt: string): string[] {
  const signals = new Set<string>();
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const match = rawLine.match(/^\s*content-signal\s*:\s*(.+)$/i);
    if (match?.[1]) {
      signals.add(match[1].replace(/#.*$/, "").trim());
    }
  }
  return Array.from(signals);
}

export async function evaluateAiGeo(params: {
  rendered: RenderedPageSnapshot;
  origin: string;
  prefetchedLlms?: CachedTextResponse;
  prefetchedRobots?: CachedTextResponse;
  noCache?: boolean;
}): Promise<CustomCategoryEvaluation> {
  const { rendered, origin, noCache = false } = params;

  const [llmsRes, robotsRes] = await Promise.all([
    params.prefetchedLlms
      ? Promise.resolve(params.prefetchedLlms)
      : fetchCachedOriginText(
          `${origin}/llms.txt`,
          "text/markdown,text/plain,*/*",
          noCache
        ),
    params.prefetchedRobots
      ? Promise.resolve(params.prefetchedRobots)
      : fetchCachedOriginText(`${origin}/robots.txt`, "text/plain,*/*", noCache),
  ]);

  // 1. llms-txt-validity
  let llmsAudit: CustomAuditEntry;
  if (llmsRes.error || (llmsRes.status !== null && llmsRes.status >= 500)) {
    llmsAudit = {
      id: "llms-txt-validity",
      title: "Site publishes a valid /llms.txt manifest for AI agents",
      description:
        "Publish a structured Markdown /llms.txt file at the site root (draft community convention; note: does not affect Google Search ranking).",
      score: null,
      scoreDisplayMode: "error",
      errorMessage:
        llmsRes.error ?? `HTTP ${llmsRes.status} while fetching /llms.txt`,
      weight: 6,
    };
  } else if (!llmsRes.ok || llmsRes.body === null) {
    llmsAudit = {
      id: "llms-txt-validity",
      title: "Site publishes a valid /llms.txt manifest for AI agents",
      description:
        "Publish a structured Markdown /llms.txt file at the site root (draft convention for AI agent discovery).",
      score: 0,
      scoreDisplayMode: "binary",
      weight: 6,
      renderOrigin: "http-header",
      displayValue: `Missing /llms.txt (HTTP ${llmsRes.status})`,
    };
  } else {
    const body = llmsRes.body;
    const hasH1 = /^#\s+.+/m.test(body);
    const hasLinksOrSections = /\[.+?\]\(https?:\/\/.+?\)|^##\s+.+/m.test(body);
    const isHtmlFallback = /<!doctype html|<html/i.test(body.slice(0, 200));

    if (isHtmlFallback) {
      llmsAudit = {
        id: "llms-txt-validity",
        title: "Site publishes a valid /llms.txt manifest for AI agents",
        description:
          "Ensure /llms.txt returns plain Markdown rather than an SPA HTML fallback page.",
        score: 0,
        scoreDisplayMode: "binary",
        weight: 6,
        renderOrigin: "http-header",
        displayValue: "/llms.txt returned HTML instead of Markdown text",
      };
    } else if (hasH1 && hasLinksOrSections) {
      llmsAudit = {
        id: "llms-txt-validity",
        title: "Site publishes a valid /llms.txt manifest for AI agents",
        description:
          "Structured Markdown /llms.txt manifest detected.",
        score: 1,
        scoreDisplayMode: "binary",
        weight: 6,
        renderOrigin: "http-header",
        displayValue: `Valid /llms.txt (${body.length} chars)`,
      };
    } else {
      llmsAudit = {
        id: "llms-txt-validity",
        title: "Site publishes a valid /llms.txt manifest for AI agents",
        description:
          "Structure /llms.txt with an H1 site title (# Site Name), summary blockquote, and Markdown links under ## sections.",
        score: 0.5,
        scoreDisplayMode: "numeric",
        weight: 6,
        renderOrigin: "http-header",
        displayValue: "/llms.txt exists but lacks Markdown # title or structured links",
      };
    }
  }

  // 2. ai-crawler-robots (3-tier separation: Search, User-Triggered, Training + Content-Signal)
  let robotsAudit: CustomAuditEntry;
  if (robotsRes.error || (robotsRes.status !== null && robotsRes.status >= 500)) {
    robotsAudit = {
      id: "ai-crawler-robots",
      title:
        "robots.txt separates AI search, user-triggered, and training crawler policies",
      description:
        "Allow AI search retrieval and user-triggered fetchers when seeking AI citations while setting your preferred training policy.",
      score: null,
      scoreDisplayMode: "error",
      errorMessage:
        robotsRes.error ?? `HTTP ${robotsRes.status} while fetching /robots.txt`,
      weight: 6,
    };
  } else if (!robotsRes.ok || robotsRes.body === null) {
    robotsAudit = {
      id: "ai-crawler-robots",
      title:
        "robots.txt separates AI search, user-triggered, and training crawler policies",
      description:
        "No robots.txt restrictions found; AI search and user-triggered agents are allowed by default.",
      score: 1,
      scoreDisplayMode: "binary",
      weight: 6,
      renderOrigin: "robots-txt",
    };
  } else {
    const txt = robotsRes.body;
    const blockedSearch = AI_SEARCH_BOTS.filter((b) =>
      isBotBlockedByRobots(txt, b)
    );
    const blockedUser = AI_USER_BOTS.filter((b) =>
      isBotBlockedByRobots(txt, b)
    );
    const blockedTraining = AI_TRAINING_BOTS.filter((b) =>
      isBotBlockedByRobots(txt, b)
    );
    const contentSignals = extractContentSignals(txt);

    const summaryParts: string[] = [];
    summaryParts.push(
      blockedSearch.length > 0
        ? `Search blocked: ${blockedSearch.join(", ")}`
        : "Search: allowed"
    );
    summaryParts.push(
      blockedUser.length > 0
        ? `User-fetch blocked: ${blockedUser.join(", ")}`
        : "User-fetch: allowed"
    );
    summaryParts.push(
      blockedTraining.length > 0
        ? `Training blocked: ${blockedTraining.join(", ")}`
        : "Training: allowed"
    );
    if (contentSignals.length > 0) {
      summaryParts.push(`Content-Signal: ${contentSignals.join(" | ")}`);
    }

    robotsAudit = {
      id: "ai-crawler-robots",
      title:
        "robots.txt separates AI search, user-triggered, and training crawler policies",
      description:
        "Keep AI search (OAI-SearchBot, PerplexityBot) and user-triggered fetchers (ChatGPT-User, Claude-User) accessible separately from training crawlers.",
      score:
        blockedSearch.length > 0
          ? 0
          : blockedUser.length > 0
            ? 0.5
            : 1,
      scoreDisplayMode: "numeric",
      weight: 6,
      renderOrigin: "robots-txt",
      displayValue: summaryParts.join(" · "),
    };
  }

  // 3. semantic-markdown-readiness (Landmarks, text ratio, & optional WebMCP hint)
  const hasContentLandmark =
    rendered.landmarks.hasMain || rendered.landmarks.hasArticle;
  const textToHtmlRatio =
    rendered.htmlLength > 0 ? rendered.mainTextLength / rendered.htmlLength : 0;
  const semanticIssues: string[] = [];

  if (!hasContentLandmark) {
    semanticIssues.push("Missing <main> or <article> semantic landmark");
  }
  if (rendered.mainTextLength < 250) {
    semanticIssues.push(`Thin readable copy (${rendered.mainTextLength} chars)`);
  }
  if (rendered.htmlLength > 10_000 && textToHtmlRatio < 0.03) {
    semanticIssues.push(
      `Very low text-to-HTML ratio (${(textToHtmlRatio * 100).toFixed(1)}%)`
    );
  }

  const webMcpNote =
    rendered.agenticSignals.webMcpToolsCount > 0
      ? `, ${rendered.agenticSignals.webMcpToolsCount} WebMCP tool(s)`
      : "";

  const semanticAudit: CustomAuditEntry = {
    id: "semantic-markdown-readiness",
    title: "Semantic HTML & agentic structure is clean for AI extraction (GEO/AEO)",
    description:
      "Wrap core content inside <main> or <article> landmarks and maintain sufficient readable text relative to HTML boilerplate.",
    score: semanticIssues.length === 0 ? 1 : 0.5,
    scoreDisplayMode: "numeric",
    weight: 5,
    renderOrigin: "ssr",
    displayValue:
      semanticIssues.length > 0
        ? semanticIssues.join("; ")
        : `Clean landmarks (${rendered.wordCount} words, ${(textToHtmlRatio * 100).toFixed(1)}% text/HTML${webMcpNote})`,
  };

  return {
    id: "ai-geo",
    title: "AI Search & Agentic Readiness (GEO/AEO)",
    audits: [llmsAudit, robotsAudit, semanticAudit],
  };
}
