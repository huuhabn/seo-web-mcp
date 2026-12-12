import {
  RankCheckInputSchema,
  RankCheckOutputSchema,
  RankReportInputSchema,
  RankReportOutputSchema,
  type RankCheckInput,
  type RankCheckOutput,
  type RankReportInput,
  type RankReportOutput,
  type RankResultItem,
  type RankRuntimeError,
} from "../schemas/rank.schema.js";
import { loadEnv } from "../utils/env.js";
import {
  appendRankSnapshot,
  getLatestPreviousPositions,
  loadRankHistory,
  normalizeDomainKey,
} from "./history-store.js";
import { fetchGscRankMetrics } from "./providers/gsc-provider.js";
import {
  mapSerpResponseToRankItem,
  queryLiveSerpWithCache,
  resolveRankProvider,
} from "./providers/index.js";
import { readDailySerpCache } from "./quota-cache.js";
import type { CannibalizationGroup, LiveSerpQueryOptions } from "./types.js";

export async function runRankCheck(
  rawInput: RankCheckInput,
  onProgress?: (message: string) => void
): Promise<RankCheckOutput> {
  loadEnv();
  const input = RankCheckInputSchema.parse(rawInput);
  const domain = normalizeDomainKey(input.domain);
  const providerUsed = resolveRankProvider(input.provider);
  onProgress?.(`Checking ${domain} via ${providerUsed}`);

  const keywords = (input.keywords ?? [])
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, input.maxKeywords);

  if (providerUsed !== "gsc" && keywords.length === 0) {
    throw new Error(
      `Provider '${providerUsed}' requires at least one keyword. Pass keywords or use provider='gsc' to auto-fetch top queries.`
    );
  }

  const history = await loadRankHistory(domain, 90, input.baseDir);
  const prevPositions = getLatestPreviousPositions(history);

  const results: RankResultItem[] = [];
  const runtimeErrors: RankRuntimeError[] = [];
  let cacheHits = 0;
  let liveQueriesExecuted = 0;
  let estimatedCredits = 0;

  if (providerUsed === "gsc") {
    if (!input.dryRun) {
      const gsc = await fetchGscRankMetrics({
        domain: input.domain,
        keywords,
        device: input.device,
        maxKeywords: input.maxKeywords,
      });
      results.push(...gsc.results);
      runtimeErrors.push(...gsc.runtimeErrors);
    }
  } else {
    let idx = 0;
    for (const kw of keywords) {
      idx += 1;
      onProgress?.(
        `[${idx}/${keywords.length}] Checking "${kw}" (${providerUsed})`
      );
      const queryOpts: LiveSerpQueryOptions = {
        keyword: kw,
        country: input.country,
        lang: input.lang,
        location: input.location,
        device: input.device,
        depth: input.depth,
      };

      if (input.dryRun) {
        const cached = await readDailySerpCache(
          providerUsed,
          queryOpts,
          input.baseDir
        );
        if (cached) {
          cacheHits += 1;
        } else {
          estimatedCredits += 1;
        }
        continue;
      }

      const { response, error } = await queryLiveSerpWithCache(
        providerUsed,
        queryOpts,
        input.baseDir
      );
      if (error) {
        runtimeErrors.push(error);
        continue;
      }
      if (response) {
        if (response.fromCache) {
          cacheHits += 1;
        } else {
          liveQueriesExecuted += 1;
          estimatedCredits += 1;
        }
        results.push(
          mapSerpResponseToRankItem(
            domain,
            response,
            input.competitors,
            prevPositions
          )
        );
      }
    }
  }

  const checkedAt = new Date().toISOString();
  let snapshotPath: string | null = null;
  if (!input.dryRun && results.length > 0) {
    snapshotPath = await appendRankSnapshot(
      {
        timestamp: checkedAt,
        domain,
        provider: providerUsed,
        country: input.country,
        lang: input.lang,
        location: input.location ?? null,
        device: input.device,
        results,
      },
      input.baseDir
    );
  }

  return RankCheckOutputSchema.parse({
    domain,
    checkedAt,
    providerUsed,
    country: input.country,
    lang: input.lang,
    location: input.location ?? null,
    device: input.device,
    dryRun: input.dryRun,
    estimatedCredits,
    cacheHits,
    liveQueriesExecuted,
    snapshotPath,
    results,
    runtimeErrors,
  });
}

function getEffectivePosition(item: RankResultItem): number | null {
  return item.liveSerpPosition ?? item.gscAvgPosition ?? null;
}

export async function buildRankReport(
  rawInput: RankReportInput
): Promise<RankReportOutput> {
  loadEnv();
  const input = RankReportInputSchema.parse(rawInput);
  const domain = normalizeDomainKey(input.domain);
  const history = await loadRankHistory(domain, input.days, input.baseDir);

  const latestByKeyword = new Map<string, RankResultItem>();
  for (const snap of history) {
    for (const item of snap.results) {
      latestByKeyword.set(item.keyword.trim().toLowerCase(), item);
    }
  }

  const allItems = Array.from(latestByKeyword.values());
  const top3: RankResultItem[] = [];
  const strikingDistance: RankResultItem[] = [];
  const declining: RankResultItem[] = [];
  const aiOverviewCitations: RankResultItem[] = [];

  let top10Count = 0;
  let improvedCount = 0;

  for (const item of allItems) {
    const pos = getEffectivePosition(item);
    if (pos !== null) {
      if (pos <= 3) top3.push(item);
      if (pos <= 10) top10Count += 1;
      if (pos >= 4 && pos <= 20) strikingDistance.push(item);
    }
    if (item.delta !== null) {
      if (item.delta > 0) improvedCount += 1;
      if (item.delta < 0) declining.push(item);
    }
    if (item.serpFeatures?.aiOverviewCited) {
      aiOverviewCitations.push(item);
    }
  }

  strikingDistance.sort(
    (a, b) => (getEffectivePosition(a) ?? 99) - (getEffectivePosition(b) ?? 99)
  );
  declining.sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0));

  // Share of Voice across target + competitors
  const trackedDomains = [
    domain,
    ...input.competitors.map((c) => normalizeDomainKey(c)),
  ];
  const shareOfVoice = trackedDomains.map((d, idx) => {
    let dTop3 = 0;
    let dTop10 = 0;
    let dTop20 = 0;
    let visibility = 0;

    for (const item of allItems) {
      const pos =
        idx === 0
          ? getEffectivePosition(item)
          : item.competitorPositions?.[d] ?? null;
      if (pos !== null) {
        if (pos <= 3) dTop3 += 1;
        if (pos <= 10) dTop10 += 1;
        if (pos <= 20) dTop20 += 1;
        if (pos <= 20) {
          visibility += Math.max(1, 21 - pos);
        }
      }
    }

    return {
      domain: d,
      top3Count: dTop3,
      top10Count: dTop10,
      top20Count: dTop20,
      visibilityScore: Number(visibility.toFixed(1)),
    };
  });

  let cannibalized: CannibalizationGroup[] = [];
  const runtimeErrors: RankRuntimeError[] = [];
  if (
    input.includeGscCannibalization &&
    (process.env.GSC_SITE_URL?.trim() ||
      process.env.GSC_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.GSC_OAUTH_REFRESH_TOKEN?.trim())
  ) {
    const gsc = await fetchGscRankMetrics({
      domain: input.domain,
      days: input.days,
      maxKeywords: 100,
    });
    cannibalized = gsc.cannibalized;
    runtimeErrors.push(...gsc.runtimeErrors);
  }

  return RankReportOutputSchema.parse({
    domain,
    generatedAt: new Date().toISOString(),
    days: input.days,
    snapshotsCount: history.length,
    summary: {
      totalKeywords: allItems.length,
      top3Count: top3.length,
      top10Count,
      strikingDistanceCount: strikingDistance.length,
      improvedCount,
      declinedCount: declining.length,
      aiOverviewCitedCount: aiOverviewCitations.length,
      cannibalizedCount: cannibalized.length,
    },
    top3,
    strikingDistance,
    declining,
    aiOverviewCitations,
    cannibalized,
    shareOfVoice,
    runtimeErrors,
  });
}
