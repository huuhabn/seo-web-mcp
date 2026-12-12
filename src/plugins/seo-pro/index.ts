import {
  fetchWithRedirectTrace,
  type FetchTraceResult,
} from "../../crawl/url-utils.js";
import type { CachedTextResponse } from "../../utils/http-cache.js";
import { evaluateAiGeo, fetchCachedOriginText } from "./ai-geo.js";
import { evaluateOnPageRich } from "./onpage-rich.js";
import { detectSiteType } from "./site-type.js";
import { evaluateSsrParity } from "./ssr-parity.js";
import type {
  CustomCategoryEvaluation,
  RenderedPageSnapshot,
  SeoCategory,
  SiteType,
} from "./types.js";

export { collectRenderedPageSnapshot } from "./collector.js";
export { computeCategoryScore, mergeCustomEvaluationsIntoLhr } from "./merge-lhr.js";
export { evaluateSsrParity } from "./ssr-parity.js";
export {
  DEPRECATED_OR_RESTRICTED_SCHEMAS,
  evaluateOnPageRich,
  extractSchemaImageCandidates,
  validateJsonLdBlocks,
} from "./onpage-rich.js";
export {
  AI_SEARCH_BOTS,
  AI_TRAINING_BOTS,
  AI_USER_BOTS,
  evaluateAiGeo,
  extractContentSignals,
  fetchCachedOriginText,
  isBotBlockedByRobots,
} from "./ai-geo.js";
export { detectSiteType } from "./site-type.js";
export type * from "./types.js";

export interface PrefetchedNetworkData {
  rawTrace: FetchTraceResult;
  llmsRes?: CachedTextResponse;
  robotsRes?: CachedTextResponse;
}

/**
 * Starts Raw HTML + origin-level /llms.txt & /robots.txt fetches in parallel
 * while Lighthouse + Chromium are navigating, eliminating sequential network waterfalls.
 */
export async function prefetchSeoProNetworkData(params: {
  url: string;
  categories: SeoCategory[];
  noCache?: boolean;
}): Promise<PrefetchedNetworkData> {
  const { url, categories, noCache = false } = params;
  const requested = new Set(categories);
  const origin = new URL(url).origin;

  const rawTracePromise = fetchWithRedirectTrace(url, { timeoutMs: 12_000 });
  const llmsPromise = requested.has("ai-geo")
    ? fetchCachedOriginText(
        `${origin}/llms.txt`,
        "text/markdown,text/plain,*/*",
        noCache
      )
    : Promise.resolve(undefined);
  const robotsPromise = requested.has("ai-geo")
    ? fetchCachedOriginText(`${origin}/robots.txt`, "text/plain,*/*", noCache)
    : Promise.resolve(undefined);

  const [rawTrace, llmsRes, robotsRes] = await Promise.all([
    rawTracePromise,
    llmsPromise,
    robotsPromise,
  ]);

  return { rawTrace, llmsRes, robotsRes };
}

export interface SeoProRunResult {
  evaluations: CustomCategoryEvaluation[];
  httpStatus: number | null;
  redirectHops: number;
  siteType: SiteType;
}

export async function runSeoProChecks(params: {
  url: string;
  device: "mobile" | "desktop";
  categories: SeoCategory[];
  rendered: RenderedPageSnapshot;
  prefetched?: PrefetchedNetworkData;
  noCache?: boolean;
}): Promise<SeoProRunResult> {
  const { url, device, categories, rendered, noCache = false } = params;
  const requested = new Set(categories);
  const siteType = detectSiteType(rendered);

  const prefetched =
    params.prefetched ??
    (await prefetchSeoProNetworkData({ url, categories, noCache }));

  const origin = new URL(rendered.finalUrl || url).origin;
  const evaluations: CustomCategoryEvaluation[] = [];

  if (requested.has("ssr-parity")) {
    evaluations.push(
      evaluateSsrParity({
        rawHtml: prefetched.rawTrace.html,
        rendered,
        rawFetchError: prefetched.rawTrace.error,
      })
    );
  }

  const asyncTasks: Array<Promise<CustomCategoryEvaluation>> = [];

  if (requested.has("onpage-rich")) {
    asyncTasks.push(
      evaluateOnPageRich({
        rendered,
        device,
        siteType,
        securityHeaders: prefetched.rawTrace.securityHeaders,
        verifyOgImage: true,
        noCache,
      })
    );
  }

  if (requested.has("ai-geo")) {
    asyncTasks.push(
      evaluateAiGeo({
        rendered,
        origin,
        prefetchedLlms: prefetched.llmsRes,
        prefetchedRobots: prefetched.robotsRes,
        noCache,
      })
    );
  }

  if (asyncTasks.length > 0) {
    evaluations.push(...(await Promise.all(asyncTasks)));
  }

  return {
    evaluations,
    httpStatus: prefetched.rawTrace.finalStatus,
    redirectHops: prefetched.rawTrace.hops.length,
    siteType,
  };
}
