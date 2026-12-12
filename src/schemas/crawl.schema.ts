import { z } from "zod";

export const CrawlAuditInputSchema = z.object({
  startUrl: z.string().url().describe("Root URL of the website."),
  sitemapUrl: z
    .string()
    .url()
    .optional()
    .describe("Explicit sitemap.xml URL. Defaults to robots.txt / /sitemap.xml discovery."),
  maxPages: z.number().int().min(1).max(500).default(50),
  concurrency: z.number().int().min(1).max(20).default(5),
  delayMs: z.number().int().min(0).max(5000).default(100),
  followInternalLinks: z.boolean().default(true),
  renderJs: z
    .boolean()
    .default(false)
    .describe("Render each crawled page with headless Chromium for CSR/SPA sites (slower, capped concurrency)."),
  maxGroupsPerIssue: z.number().int().min(1).max(50).default(10),
  maxUrlsPerGroup: z.number().int().min(2).max(20).default(5),
  saveReport: z.boolean().default(true),
  outputDir: z.string().optional(),
});

const DuplicateGroupSchema = z.object({
  value: z.string(),
  count: z.number().int().min(2),
  urls: z.array(z.string()),
});

const RedirectIssueSchema = z.object({
  startUrl: z.string(),
  kind: z.enum(["chain", "loop", "max_hops_exceeded"]),
  hopCount: z.number().int().min(1),
  hops: z.array(
    z.object({
      url: z.string(),
      status: z.number().int(),
    })
  ),
  finalUrl: z.string().nullable(),
});

const HreflangIssueSchema = z.object({
  url: z.string(),
  kind: z.enum([
    "invalid_code",
    "missing_self_reference",
    "missing_return_link",
    "target_error",
    "html_lang_mismatch",
  ]),
  hreflang: z.string(),
  targetUrl: z.string().nullable(),
  detail: z.string(),
});

export const CrawlAuditOutputSchema = z.object({
  crawlId: z.string(),
  meta: z.object({
    origin: z.string(),
    sitemapSources: z.array(z.string()),
    totalUrlsInSitemap: z.number().int().min(0),
    pagesCrawled: z.number().int().min(0),
    indexablePages: z.number().int().min(0),
    partialCrawl: z.boolean(),
    renderedWithJs: z.boolean().optional(),
    durationMs: z.number().int().min(0),
  }),
  summary: z.object({
    duplicateTitleGroups: z.number().int().min(0),
    duplicateDescriptionGroups: z.number().int().min(0),
    duplicateH1Groups: z.number().int().min(0),
    orphanPagesCount: z.number().int().min(0),
    redirectIssuesCount: z.number().int().min(0),
    brokenPagesCount: z.number().int().min(0),
    hreflangIssuesCount: z.number().int().min(0),
    queryParamUrlsCount: z.number().int().min(0).optional(),
  }),
  issues: z.object({
    duplicates: z.object({
      titles: z.array(DuplicateGroupSchema),
      descriptions: z.array(DuplicateGroupSchema),
      h1s: z.array(DuplicateGroupSchema),
    }),
    orphanPages: z.object({
      isPartialWarning: z.boolean(),
      urls: z.array(z.string()),
    }),
    redirectIssues: z.array(RedirectIssueSchema),
    brokenPages: z.array(
      z.object({
        url: z.string(),
        status: z.number().int().nullable(),
        error: z.string().optional(),
        linkedFromSample: z.array(z.string()),
      })
    ),
    hreflangIssues: z.array(HreflangIssueSchema),
  }),
  artifactPath: z.string().optional(),
});

export type CrawlAuditInput = z.input<typeof CrawlAuditInputSchema>;
export type CrawlAuditOutput = z.infer<typeof CrawlAuditOutputSchema>;
