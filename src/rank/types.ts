import type {
  RankDevice,
  RankProvider,
  RankResultItem,
  RankRuntimeError,
  SerpFeatures,
} from "../schemas/rank.schema.js";

export type ActiveRankProvider = Exclude<RankProvider, "auto">;

export interface SerpOrganicResult {
  position: number;
  url: string;
  title: string;
  snippet?: string;
}

export interface SerpQueryResponse {
  provider: Exclude<ActiveRankProvider, "gsc">;
  keyword: string;
  organic: SerpOrganicResult[];
  paaQuestions: string[];
  aiOverviewUrls: string[];
  serpFeatures: SerpFeatures;
  fromCache: boolean;
}

export interface LiveSerpQueryOptions {
  keyword: string;
  country: string;
  lang: string;
  location?: string;
  device: RankDevice;
  depth: number;
}

export interface LiveSerpProvider {
  readonly name: Exclude<ActiveRankProvider, "gsc">;
  isConfigured(): boolean;
  search(opts: LiveSerpQueryOptions): Promise<SerpQueryResponse>;
}

export interface RankSnapshotRecord {
  timestamp: string;
  domain: string;
  provider: ActiveRankProvider;
  country: string;
  lang: string;
  location: string | null;
  device: RankDevice;
  results: RankResultItem[];
}

export interface CannibalizationGroup {
  query: string;
  urls: Array<{
    url: string;
    clicks: number;
    impressions: number;
    position: number;
  }>;
}

export interface ProviderBatchResult {
  results: RankResultItem[];
  runtimeErrors: RankRuntimeError[];
  cacheHits: number;
  liveQueriesExecuted: number;
}
