import type {
  LiveSerpProvider,
  LiveSerpQueryOptions,
  SerpOrganicResult,
  SerpQueryResponse,
} from "../types.js";

export class SerperApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
    this.name = "SerperApiError";
  }
}

interface SerperRawResponse {
  organic?: Array<{
    position?: number;
    link?: string;
    title?: string;
    snippet?: string;
  }>;
  answerBox?: {
    link?: string;
    title?: string;
    snippet?: string;
  };
  peopleAlsoAsk?: Array<{ question?: string }>;
  places?: Array<unknown>;
  aiOverview?: {
    references?: Array<{ link?: string }>;
    citations?: Array<{ link?: string }>;
  };
}

export const serperProvider: LiveSerpProvider = {
  name: "serper",
  isConfigured(): boolean {
    return Boolean(process.env.SERPER_API_KEY?.trim());
  },
  async search(opts: LiveSerpQueryOptions): Promise<SerpQueryResponse> {
    const apiKey = process.env.SERPER_API_KEY?.trim();
    if (!apiKey) {
      throw new SerperApiError("SERPER_API_KEY is not configured.");
    }

    const body: Record<string, unknown> = {
      q: opts.keyword,
      gl: opts.country.toLowerCase(),
      hl: opts.lang.toLowerCase(),
      num: Math.min(100, Math.max(10, opts.depth)),
    };
    if (opts.location?.trim()) {
      body.location = opts.location.trim();
    }

    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new SerperApiError(
        `Serper API HTTP ${res.status}: ${text.slice(0, 200) || res.statusText}`,
        res.status
      );
    }

    const data = (await res.json()) as SerperRawResponse;
    const organic: SerpOrganicResult[] = (data.organic ?? [])
      .filter((item) => Boolean(item.link))
      .map((item, idx) => ({
        position: item.position ?? idx + 1,
        url: item.link!,
        title: item.title ?? "",
        snippet: item.snippet,
      }));

    const paaQuestions = (data.peopleAlsoAsk ?? [])
      .map((p) => p.question?.trim() ?? "")
      .filter(Boolean);

    const aiRefs = [
      ...(data.aiOverview?.references ?? []),
      ...(data.aiOverview?.citations ?? []),
    ]
      .map((r) => r.link?.trim() ?? "")
      .filter(Boolean);

    let featuredSnippetDomain: string | null = null;
    if (data.answerBox?.link) {
      try {
        featuredSnippetDomain = new URL(data.answerBox.link).hostname.replace(/^www\./, "");
      } catch {
        featuredSnippetDomain = null;
      }
    }

    return {
      provider: "serper",
      keyword: opts.keyword,
      organic,
      paaQuestions,
      aiOverviewUrls: aiRefs,
      serpFeatures: {
        aiOverviewPresent: Boolean(data.aiOverview),
        aiOverviewCited: false,
        featuredSnippet: Boolean(data.answerBox),
        featuredSnippetDomain,
        localPack: Array.isArray(data.places) && data.places.length > 0,
        paaCount: paaQuestions.length,
      },
      fromCache: false,
    };
  },
};
