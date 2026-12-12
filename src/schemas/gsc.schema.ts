import { z } from "zod";

export const GscInspectUrlsInputSchema = z.object({
  siteUrl: z
    .string()
    .min(1)
    .optional()
    .describe(
      "GSC property URL (e.g., 'sc-domain:example.com' or 'https://example.com/'). Defaults to GSC_SITE_URL."
    ),
  urls: z
    .array(z.string().url())
    .min(1)
    .max(100)
    .describe("List of URLs to inspect via GSC URL Inspection API."),
  concurrency: z.number().int().min(1).max(10).default(4),
  bypassCache: z.boolean().default(false),
  languageCode: z.string().default("en-US"),
});

export const GscRichResultIssueSchema = z.object({
  richResultType: z.string(),
  severity: z.enum(["ERROR", "WARNING", "SEVERITY_UNSPECIFIED"]),
  issueMessage: z.string(),
});

export const GscUrlInspectionItemSchema = z.object({
  url: z.string(),
  fromCache: z.boolean(),
  indexVerdict: z.string(),
  coverageState: z.string(),
  robotsTxtState: z.string().nullable(),
  indexingState: z.string().nullable(),
  pageFetchState: z.string().nullable(),
  googleCanonical: z.string().nullable(),
  userCanonical: z.string().nullable(),
  lastCrawlTime: z.string().nullable(),
  richResultsVerdict: z.string().nullable(),
  richResultsIssues: z.array(GscRichResultIssueSchema),
  error: z.string().optional(),
});

export const GscInspectUrlsOutputSchema = z.object({
  siteUrl: z.string(),
  inspectedCount: z.number().int().min(0),
  cacheHits: z.number().int().min(0),
  quota: z.object({
    usedToday: z.number().int().min(0),
    dailyLimit: z.number().int().positive(),
    remainingToday: z.number().int().min(0),
  }),
  results: z.array(GscUrlInspectionItemSchema),
});

export const GscAuditIssuesInputSchema = z.object({
  siteUrl: z
    .string()
    .min(1)
    .optional()
    .describe("GSC property URL (defaults to GSC_SITE_URL)."),
  source: z
    .enum(["auto", "sitemap", "analytics", "csv"])
    .default("auto")
    .describe(
      "URL ingestion source: csv (GSC Web UI Table.csv), analytics (top/dropping pages), sitemap (sitemaps.list), or auto (combines available sources)."
    ),
  gscCsvPath: z
    .string()
    .optional()
    .describe("Path to CSV exported from GSC Web UI (Pages aren't indexed or Invalid items)."),
  maxInspectUrls: z.number().int().min(1).max(200).default(30),
  concurrency: z.number().int().min(1).max(10).default(4),
  includeAnalyticsDrops: z.boolean().default(true),
  bypassCache: z.boolean().default(false),
  saveReport: z.boolean().default(true),
  outputDir: z.string().optional(),
});

export const GscSitemapsInputSchema = z.object({
  siteUrl: z
    .string()
    .min(1)
    .optional()
    .describe("GSC property URL (defaults to GSC_SITE_URL)."),
  action: z.enum(["list", "get", "submit"]).default("list"),
  feedpath: z
    .string()
    .url()
    .optional()
    .describe("Full sitemap URL (required for action='get' or action='submit')."),
});

export type GscInspectUrlsInput = z.input<typeof GscInspectUrlsInputSchema>;
export type GscUrlInspectionItem = z.infer<typeof GscUrlInspectionItemSchema>;
export type GscInspectUrlsOutput = z.infer<typeof GscInspectUrlsOutputSchema>;
export type GscAuditIssuesInput = z.input<typeof GscAuditIssuesInputSchema>;
export type GscSitemapsInput = z.input<typeof GscSitemapsInputSchema>;
