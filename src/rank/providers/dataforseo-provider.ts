import type {
  LiveSerpProvider,
  LiveSerpQueryOptions,
  SerpOrganicResult,
  SerpQueryResponse,
} from "../types.js";

export class DataForSeoError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "DataForSeoError";
  }
}

interface DataForSeoItem {
  type?: string;
  rank_absolute?: number;
  rank_group?: number;
  url?: string;
  title?: string;
  description?: string;
  items?: Array<{
    title?: string;
    url?: string;
    references?: Array<{ url?: string }>;
  }>;
  references?: Array<{ url?: string }>;
}

interface DataForSeoResponse {
  status_code?: number;
  status_message?: string;
  tasks?: Array<{
    status_code?: number;
    status_message?: string;
    result?: Array<{
      items?: DataForSeoItem[];
    }>;
  }>;
}

function resolveBasicAuthHeader(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes(":")) {
    return `Basic ${Buffer.from(trimmed, "utf-8").toString("base64")}`;
  }
  return trimmed.startsWith("Basic ") ? trimmed : `Basic ${trimmed}`;
}

export const dataForSeoProvider: LiveSerpProvider = {
  name: "dataforseo",
  isConfigured(): boolean {
    return Boolean(process.env.DATAFORSEO_AUTH?.trim());
  },
  async search(opts: LiveSerpQueryOptions): Promise<SerpQueryResponse> {
    const authRaw = process.env.DATAFORSEO_AUTH?.trim();
    if (!authRaw) {
      throw new DataForSeoError("DATAFORSEO_AUTH is not configured.");
    }

    const taskPayload: Record<string, unknown> = {
      keyword: opts.keyword,
      language_code: opts.lang.toLowerCase(),
      location_name: opts.location?.trim() || (opts.country.toLowerCase() === "vn" ? "Vietnam" : "United States"),
      device: opts.device,
      depth: Math.min(100, Math.max(10, opts.depth)),
    };

    const res = await fetch(
      "https://api.dataforseo.com/v3/serp/google/organic/live/advanced",
      {
        method: "POST",
        headers: {
          Authorization: resolveBasicAuthHeader(authRaw),
          "Content-Type": "application/json",
        },
        body: JSON.stringify([taskPayload]),
        signal: AbortSignal.timeout(25_000),
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new DataForSeoError(
        `DataForSEO HTTP ${res.status}: ${text.slice(0, 200) || res.statusText}`,
        res.status
      );
    }

    const data = (await res.json()) as DataForSeoResponse;
    const task = data.tasks?.[0];
    if (task && task.status_code && task.status_code >= 40000) {
      throw new DataForSeoError(
        `DataForSEO task error ${task.status_code}: ${task.status_message ?? "Unknown"}`,
        task.status_code
      );
    }

    const items = task?.result?.[0]?.items ?? [];
    const organic: SerpOrganicResult[] = [];
    const paaQuestions: string[] = [];
    const aiOverviewUrls: string[] = [];
    let aiOverviewPresent = false;
    let featuredSnippet = false;
    let featuredSnippetDomain: string | null = null;
    let localPack = false;

    for (const item of items) {
      if (item.type === "organic" && item.url) {
        organic.push({
          position: item.rank_absolute ?? item.rank_group ?? organic.length + 1,
          url: item.url,
          title: item.title ?? "",
          snippet: item.description,
        });
      } else if (item.type === "featured_snippet") {
        featuredSnippet = true;
        if (item.url) {
          try {
            featuredSnippetDomain = new URL(item.url).hostname.replace(/^www\./, "");
          } catch {
            featuredSnippetDomain = null;
          }
        }
      } else if (item.type === "people_also_ask") {
        for (const q of item.items ?? []) {
          if (q.title?.trim()) paaQuestions.push(q.title.trim());
        }
      } else if (item.type === "local_pack") {
        localPack = true;
      } else if (item.type === "ai_overview") {
        aiOverviewPresent = true;
        for (const r of item.references ?? []) {
          if (r.url?.trim()) aiOverviewUrls.push(r.url.trim());
        }
        for (const sub of item.items ?? []) {
          for (const r of sub.references ?? []) {
            if (r.url?.trim()) aiOverviewUrls.push(r.url.trim());
          }
        }
      }
    }

    return {
      provider: "dataforseo",
      keyword: opts.keyword,
      organic,
      paaQuestions,
      aiOverviewUrls,
      serpFeatures: {
        aiOverviewPresent,
        aiOverviewCited: false,
        featuredSnippet,
        featuredSnippetDomain,
        localPack,
        paaCount: paaQuestions.length,
      },
      fromCache: false,
    };
  },
};
