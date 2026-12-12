import { resolveGscSiteUrl } from "../../gsc/auth.js";
import { querySearchAnalytics } from "../../gsc/client.js";
import type {
  RankDevice,
  RankResultItem,
  RankRuntimeError,
} from "../../schemas/rank.schema.js";
import type { CannibalizationGroup } from "../types.js";

function isoDateDaysAgo(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

function resolveEffectiveSiteUrl(domain: string): string {
  if (process.env.GSC_SITE_URL?.trim()) {
    return resolveGscSiteUrl();
  }
  const clean = domain.trim();
  if (clean.startsWith("sc-domain:") || clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }
  return `sc-domain:${clean.replace(/^www\./, "").split("/")[0]}`;
}

export async function fetchGscRankMetrics(opts: {
  domain: string;
  keywords?: string[];
  device?: RankDevice;
  maxKeywords?: number;
  days?: number;
}): Promise<{
  results: RankResultItem[];
  cannibalized: CannibalizationGroup[];
  runtimeErrors: RankRuntimeError[];
}> {
  const runtimeErrors: RankRuntimeError[] = [];
  const days = opts.days ?? 28;
  const maxKeywords = opts.maxKeywords ?? 25;

  let siteUrl: string;
  try {
    siteUrl = resolveEffectiveSiteUrl(opts.domain);
  } catch (err) {
    runtimeErrors.push({
      provider: "gsc",
      message: err instanceof Error ? err.message : String(err),
    });
    return { results: [], cannibalized: [], runtimeErrors };
  }

  const recentEnd = isoDateDaysAgo(2);
  const recentStart = isoDateDaysAgo(days + 2);
  const prevEnd = isoDateDaysAgo(days + 3);
  const prevStart = isoDateDaysAgo(days * 2 + 3);

  const dimensionFilterGroups = opts.device
    ? [
        {
          filters: [
            {
              dimension: "device",
              operator: "equals",
              expression: opts.device.toUpperCase(),
            },
          ],
        },
      ]
    : undefined;

  try {
    const [recentRows, prevRows] = await Promise.all([
      querySearchAnalytics(siteUrl, {
        startDate: recentStart,
        endDate: recentEnd,
        dimensions: ["query", "page"],
        rowLimit: 500,
        ...(dimensionFilterGroups ? { dimensionFilterGroups } : {}),
      }),
      querySearchAnalytics(siteUrl, {
        startDate: prevStart,
        endDate: prevEnd,
        dimensions: ["query"],
        rowLimit: 500,
        ...(dimensionFilterGroups ? { dimensionFilterGroups } : {}),
      }),
    ]);

    const prevMap = new Map<string, number>();
    for (const row of prevRows) {
      const q = row.keys?.[0]?.trim().toLowerCase();
      if (q && typeof row.position === "number") {
        prevMap.set(q, Number(row.position.toFixed(1)));
      }
    }

    const byQuery = new Map<
      string,
      {
        query: string;
        bestUrl: string;
        totalClicks: number;
        totalImpressions: number;
        weightedPosSum: number;
        urls: Map<string, { clicks: number; impressions: number; position: number }>;
      }
    >();

    for (const row of recentRows) {
      const rawQuery = row.keys?.[0]?.trim();
      const page = row.keys?.[1]?.trim();
      if (!rawQuery || !page) continue;
      const key = rawQuery.toLowerCase();
      const clicks = row.clicks ?? 0;
      const impressions = row.impressions ?? 0;
      const position = row.position ?? 0;

      let entry = byQuery.get(key);
      if (!entry) {
        entry = {
          query: rawQuery,
          bestUrl: page,
          totalClicks: 0,
          totalImpressions: 0,
          weightedPosSum: 0,
          urls: new Map(),
        };
        byQuery.set(key, entry);
      }
      entry.totalClicks += clicks;
      entry.totalImpressions += impressions;
      entry.weightedPosSum += position * Math.max(1, impressions);

      const existingUrl = entry.urls.get(page);
      if (!existingUrl || impressions > existingUrl.impressions) {
        entry.urls.set(page, {
          clicks,
          impressions,
          position: Number(position.toFixed(1)),
        });
      }

      const bestStats = entry.urls.get(entry.bestUrl);
      if (!bestStats || impressions > bestStats.impressions) {
        entry.bestUrl = page;
      }
    }

    const targetSet =
      opts.keywords && opts.keywords.length > 0
        ? new Set(opts.keywords.map((k) => k.trim().toLowerCase()))
        : null;

    const candidates = Array.from(byQuery.values())
      .filter((item) => !targetSet || targetSet.has(item.query.toLowerCase()))
      .sort((a, b) => b.totalImpressions - a.totalImpressions)
      .slice(0, maxKeywords);

    const results: RankResultItem[] = candidates.map((item) => {
      const weightDenom = item.totalImpressions > 0 ? item.totalImpressions : item.urls.size;
      const avgPos = Number((item.weightedPosSum / Math.max(1, weightDenom)).toFixed(1));
      const prevPos = prevMap.get(item.query.toLowerCase()) ?? null;
      const delta =
        prevPos !== null ? Number((prevPos - avgPos).toFixed(1)) : null;

      return {
        keyword: item.query,
        provider: "gsc",
        liveSerpPosition: null,
        gscAvgPosition: avgPos,
        url: item.bestUrl,
        previousPosition: prevPos,
        delta,
        clicks: item.totalClicks,
        impressions: item.totalImpressions,
        ctr:
          item.totalImpressions > 0
            ? Number((item.totalClicks / item.totalImpressions).toFixed(4))
            : 0,
        fromCache: false,
      };
    });

    // Ensure requested keywords with 0 impressions still appear honestly
    if (opts.keywords && opts.keywords.length > 0) {
      const seen = new Set(results.map((r) => r.keyword.toLowerCase()));
      for (const kw of opts.keywords.slice(0, maxKeywords)) {
        if (!seen.has(kw.trim().toLowerCase())) {
          results.push({
            keyword: kw.trim(),
            provider: "gsc",
            liveSerpPosition: null,
            gscAvgPosition: null,
            url: null,
            previousPosition: null,
            delta: null,
            clicks: 0,
            impressions: 0,
            ctr: 0,
            fromCache: false,
          });
        }
      }
    }

    const cannibalized: CannibalizationGroup[] = [];
    for (const item of byQuery.values()) {
      if (item.urls.size >= 2) {
        const urls = Array.from(item.urls.entries())
          .map(([url, stats]) => ({ url, ...stats }))
          .filter((u) => u.impressions >= 10)
          .sort((a, b) => b.impressions - a.impressions);
        if (urls.length >= 2) {
          cannibalized.push({ query: item.query, urls });
        }
      }
    }
    cannibalized.sort((a, b) => {
      const impA = a.urls.reduce((s, u) => s + u.impressions, 0);
      const impB = b.urls.reduce((s, u) => s + u.impressions, 0);
      return impB - impA;
    });

    return { results, cannibalized: cannibalized.slice(0, 20), runtimeErrors };
  } catch (err) {
    runtimeErrors.push({
      provider: "gsc",
      message: err instanceof Error ? err.message : String(err),
    });
    return { results: [], cannibalized: [], runtimeErrors };
  }
}
