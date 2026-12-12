import type {
  LiveSerpProvider,
  LiveSerpQueryOptions,
  SerpOrganicResult,
  SerpQueryResponse,
} from "../types.js";

export class SerpApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "SerpApiError";
  }
}

interface SerpApiRawResponse {
  organic_results?: Array<{
    position?: number;
    link?: string;
    title?: string;
    snippet?: string;
  }>;
  answer_box?: {
    link?: string;
  };
  related_questions?: Array<{ question?: string }>;
  local_results?: { places?: Array<unknown> } | Array<unknown>;
  ai_overview?: {
    references?: Array<{ link?: string }>;
  };
  error?: string;
}

export const serpApiProvider: LiveSerpProvider = {
  name: "serpapi",
  isConfigured(): boolean {
    return Boolean(process.env.SERPAPI_KEY?.trim());
  },
  async search(opts: LiveSerpQueryOptions): Promise<SerpQueryResponse> {
    const apiKey = process.env.SERPAPI_KEY?.trim();
    if (!apiKey) {
      throw new SerpApiError("SERPAPI_KEY is not configured.");
    }

    const params = new URLSearchParams({
      engine: "google",
      q: opts.keyword,
      gl: opts.country.toLowerCase(),
      hl: opts.lang.toLowerCase(),
      num: String(Math.min(100, Math.max(10, opts.depth))),
      device: opts.device,
      api_key: apiKey,
    });
    if (opts.location?.trim()) {
      params.set("location", opts.location.trim());
    }

    const res = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new SerpApiError(
        `SerpApi HTTP ${res.status}: ${text.slice(0, 200) || res.statusText}`,
        res.status
      );
    }

    const data = (await res.json()) as SerpApiRawResponse;
    if (data.error) {
      throw new SerpApiError(`SerpApi error: ${data.error}`);
    }

    const organic: SerpOrganicResult[] = (data.organic_results ?? [])
      .filter((item) => Boolean(item.link))
      .map((item, idx) => ({
        position: item.position ?? idx + 1,
        url: item.link!,
        title: item.title ?? "",
        snippet: item.snippet,
      }));

    const paaQuestions = (data.related_questions ?? [])
      .map((q) => q.question?.trim() ?? "")
      .filter(Boolean);

    const aiRefs = (data.ai_overview?.references ?? [])
      .map((r) => r.link?.trim() ?? "")
      .filter(Boolean);

    let featuredSnippetDomain: string | null = null;
    if (data.answer_box?.link) {
      try {
        featuredSnippetDomain = new URL(data.answer_box.link).hostname.replace(/^www\./, "");
      } catch {
        featuredSnippetDomain = null;
      }
    }

    const hasLocal = Array.isArray(data.local_results)
      ? data.local_results.length > 0
      : Boolean(data.local_results?.places && data.local_results.places.length > 0);

    return {
      provider: "serpapi",
      keyword: opts.keyword,
      organic,
      paaQuestions,
      aiOverviewUrls: aiRefs,
      serpFeatures: {
        aiOverviewPresent: Boolean(data.ai_overview),
        aiOverviewCited: false,
        featuredSnippet: Boolean(data.answer_box),
        featuredSnippetDomain,
        localPack: hasLocal,
        paaCount: paaQuestions.length,
      },
      fromCache: false,
    };
  },
};
