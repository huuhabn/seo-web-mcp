import { z } from "zod";

export const RankProviderEnum = z.enum([
  "auto",
  "gsc",
  "serper",
  "serpapi",
  "dataforseo",
]);

export const RankDeviceEnum = z.enum(["mobile", "desktop"]);

export const SerpFeaturesSchema = z.object({
  aiOverviewPresent: z.boolean().default(false),
  aiOverviewCited: z.boolean().default(false),
  featuredSnippet: z.boolean().default(false),
  featuredSnippetDomain: z.string().nullable().default(null),
  localPack: z.boolean().default(false),
  paaCount: z.number().int().min(0).default(0),
});

export const RankResultItemSchema = z.object({
  keyword: z.string(),
  provider: z.enum(["gsc", "serper", "serpapi", "dataforseo"]),
  /** Live SERP position at the configured gl/hl/location/device (null if not in top depth). */
  liveSerpPosition: z.number().int().min(1).nullable().default(null),
  /** GSC average position weighted by impressions (never mixed with liveSerpPosition). */
  gscAvgPosition: z.number().min(0).nullable().default(null),
  url: z.string().nullable().default(null),
  previousPosition: z.number().min(0).nullable().default(null),
  /** Positive means rank improved (e.g. from 10 -> 4 is +6); negative means rank dropped. */
  delta: z.number().nullable().default(null),
  clicks: z.number().int().min(0).optional(),
  impressions: z.number().int().min(0).optional(),
  ctr: z.number().min(0).optional(),
  serpFeatures: SerpFeaturesSchema.optional(),
  competitorPositions: z.record(z.string(), z.number().int().min(1).nullable()).optional(),
  fromCache: z.boolean().default(false),
});

export const RankRuntimeErrorSchema = z.object({
  keyword: z.string().optional(),
  provider: z.string(),
  statusCode: z.number().int().optional(),
  message: z.string(),
});

export const RankCheckInputSchema = z.object({
  domain: z
    .string()
    .min(1)
    .describe("Target domain or URL (e.g., ecocoir.vn or https://ecocoir.vn)."),
  keywords: z
    .array(z.string().min(1))
    .optional()
    .describe(
      "Keywords to check. Optional when using GSC mode (auto-fetches top queries if omitted)."
    ),
  country: z
    .string()
    .min(2)
    .max(5)
    .default("vn")
    .describe("Google gl country code (e.g., vn, us, gb)."),
  lang: z
    .string()
    .min(2)
    .max(10)
    .default("vi")
    .describe("Google hl language code (e.g., vi, en)."),
  location: z
    .string()
    .optional()
    .describe("Optional geo location string (e.g., 'Ho Chi Minh City, Vietnam')."),
  device: RankDeviceEnum.default("mobile"),
  provider: RankProviderEnum.default("auto"),
  competitors: z
    .array(z.string().min(1))
    .max(10)
    .default([])
    .describe("Optional competitor domains to benchmark on the same SERP."),
  maxKeywords: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe("Safety cap on keywords per run to prevent accidental API credit burn."),
  depth: z
    .number()
    .int()
    .min(10)
    .max(100)
    .default(20)
    .describe("SERP depth to inspect (10-100)."),
  dryRun: z
    .boolean()
    .default(false)
    .describe("Estimate API credits without calling external Live SERP providers."),
  baseDir: z.string().optional(),
});

export const RankCheckOutputSchema = z.object({
  domain: z.string(),
  checkedAt: z.string(),
  providerUsed: z.enum(["gsc", "serper", "serpapi", "dataforseo"]),
  country: z.string(),
  lang: z.string(),
  location: z.string().nullable(),
  device: RankDeviceEnum,
  dryRun: z.boolean(),
  estimatedCredits: z.number().int().min(0),
  cacheHits: z.number().int().min(0),
  liveQueriesExecuted: z.number().int().min(0),
  snapshotPath: z.string().nullable(),
  results: z.array(RankResultItemSchema),
  runtimeErrors: z.array(RankRuntimeErrorSchema),
});

export const RankReportInputSchema = z.object({
  domain: z.string().min(1),
  days: z.number().int().min(1).max(365).default(28),
  competitors: z.array(z.string().min(1)).max(10).default([]),
  includeGscCannibalization: z.boolean().default(true),
  baseDir: z.string().optional(),
});

export const RankReportOutputSchema = z.object({
  domain: z.string(),
  generatedAt: z.string(),
  days: z.number().int(),
  snapshotsCount: z.number().int().min(0),
  summary: z.object({
    totalKeywords: z.number().int().min(0),
    top3Count: z.number().int().min(0),
    top10Count: z.number().int().min(0),
    strikingDistanceCount: z.number().int().min(0),
    improvedCount: z.number().int().min(0),
    declinedCount: z.number().int().min(0),
    aiOverviewCitedCount: z.number().int().min(0),
    cannibalizedCount: z.number().int().min(0),
  }),
  top3: z.array(RankResultItemSchema),
  strikingDistance: z.array(RankResultItemSchema),
  declining: z.array(RankResultItemSchema),
  aiOverviewCitations: z.array(RankResultItemSchema),
  cannibalized: z.array(
    z.object({
      query: z.string(),
      urls: z.array(
        z.object({
          url: z.string(),
          clicks: z.number(),
          impressions: z.number(),
          position: z.number(),
        })
      ),
    })
  ),
  shareOfVoice: z.array(
    z.object({
      domain: z.string(),
      top3Count: z.number().int().min(0),
      top10Count: z.number().int().min(0),
      top20Count: z.number().int().min(0),
      visibilityScore: z.number().min(0),
    })
  ),
  runtimeErrors: z.array(RankRuntimeErrorSchema),
});

export type RankProvider = z.infer<typeof RankProviderEnum>;
export type RankDevice = z.infer<typeof RankDeviceEnum>;
export type SerpFeatures = z.infer<typeof SerpFeaturesSchema>;
export type RankResultItem = z.infer<typeof RankResultItemSchema>;
export type RankRuntimeError = z.infer<typeof RankRuntimeErrorSchema>;
export type RankCheckInput = z.input<typeof RankCheckInputSchema>;
export type RankCheckOutput = z.infer<typeof RankCheckOutputSchema>;
export type RankReportInput = z.input<typeof RankReportInputSchema>;
export type RankReportOutput = z.infer<typeof RankReportOutputSchema>;
