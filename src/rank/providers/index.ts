import type {
  RankProvider,
  RankResultItem,
  RankRuntimeError,
} from "../../schemas/rank.schema.js";
import { normalizeDomainKey } from "../history-store.js";
import {
  readDailySerpCache,
  recordRankProviderCredit,
  writeDailySerpCache,
} from "../quota-cache.js";
import type {
  ActiveRankProvider,
  LiveSerpProvider,
  LiveSerpQueryOptions,
  SerpQueryResponse,
} from "../types.js";
import { dataForSeoProvider } from "./dataforseo-provider.js";
import { serperProvider } from "./serper-provider.js";
import { serpApiProvider } from "./serpapi-provider.js";

const LIVE_PROVIDERS: LiveSerpProvider[] = [
  serperProvider,
  serpApiProvider,
  dataForSeoProvider,
];

export function hasAnyLiveSerpKey(): boolean {
  return LIVE_PROVIDERS.some((p) => p.isConfigured());
}

export function getConfiguredLiveSerpProviders(): Array<
  Exclude<ActiveRankProvider, "gsc">
> {
  return LIVE_PROVIDERS.filter((p) => p.isConfigured()).map((p) => p.name);
}

export function resolveRankProvider(requested: RankProvider): ActiveRankProvider {
  if (requested === "gsc") return "gsc";
  if (requested !== "auto") {
    const match = LIVE_PROVIDERS.find((p) => p.name === requested);
    if (!match?.isConfigured()) {
      throw new Error(
        `Requested rank provider '${requested}' is not configured. Set its API key in .env or use provider='auto' / 'gsc'.`
      );
    }
    return requested;
  }

  const firstLive = LIVE_PROVIDERS.find((p) => p.isConfigured());
  return firstLive ? firstLive.name : "gsc";
}

export function getLiveProvider(
  name: Exclude<ActiveRankProvider, "gsc">
): LiveSerpProvider {
  const found = LIVE_PROVIDERS.find((p) => p.name === name);
  if (!found) {
    throw new Error(`Unknown Live SERP provider: ${name}`);
  }
  return found;
}

export function domainMatchesUrl(targetDomain: string, rawUrl: string): boolean {
  const cleanTarget = normalizeDomainKey(targetDomain);
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    return host === cleanTarget || host.endsWith(`.${cleanTarget}`);
  } catch {
    return false;
  }
}

export async function queryLiveSerpWithCache(
  providerName: Exclude<ActiveRankProvider, "gsc">,
  opts: LiveSerpQueryOptions,
  baseDir?: string
): Promise<{
  response: SerpQueryResponse | null;
  error: RankRuntimeError | null;
}> {
  const cached = await readDailySerpCache(providerName, opts, baseDir);
  if (cached) {
    return { response: cached, error: null };
  }

  const provider = getLiveProvider(providerName);
  try {
    const response = await provider.search(opts);
    await writeDailySerpCache(providerName, opts, response, baseDir);
    await recordRankProviderCredit(providerName, 1, baseDir);
    return { response, error: null };
  } catch (err) {
    const statusCode =
      typeof (err as { statusCode?: unknown }).statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : undefined;
    return {
      response: null,
      error: {
        keyword: opts.keyword,
        provider: providerName,
        statusCode,
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

export function mapSerpResponseToRankItem(
  domain: string,
  response: SerpQueryResponse,
  competitors: string[],
  previousPositions: Map<string, number>
): RankResultItem {
  const match = response.organic.find((entry) =>
    domainMatchesUrl(domain, entry.url)
  );
  const livePos = match ? match.position : null;
  const prevPos =
    previousPositions.get(response.keyword.trim().toLowerCase()) ?? null;
  const delta =
    livePos !== null && prevPos !== null
      ? Number((prevPos - livePos).toFixed(1))
      : null;

  const aiOverviewCited = response.aiOverviewUrls.some((u) =>
    domainMatchesUrl(domain, u)
  );

  const competitorPositions: Record<string, number | null> = {};
  for (const comp of competitors) {
    const compKey = normalizeDomainKey(comp);
    const compMatch = response.organic.find((entry) =>
      domainMatchesUrl(compKey, entry.url)
    );
    competitorPositions[compKey] = compMatch ? compMatch.position : null;
  }

  return {
    keyword: response.keyword,
    provider: response.provider,
    liveSerpPosition: livePos,
    gscAvgPosition: null,
    url: match?.url ?? null,
    previousPosition: prevPos,
    delta,
    serpFeatures: {
      ...response.serpFeatures,
      aiOverviewCited,
    },
    ...(competitors.length > 0 ? { competitorPositions } : {}),
    fromCache: response.fromCache,
  };
}
