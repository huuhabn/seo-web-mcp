import { z } from "zod";
import { ContentScoreOutputSchema } from "./content.schema.js";

export const CategoryEnum = z.enum([
  "seo",
  "ssr-parity",
  "onpage-rich",
  "ai-geo",
  "a11y",
  "best-practices",
]);

export const SeverityEnum = z.enum(["critical", "warning", "info"]);

export const SiteTypeEnum = z.enum([
  "ecommerce",
  "saas",
  "publisher",
  "local",
  "generic",
]);

export const RenderOriginEnum = z.enum([
  "ssr",
  "csr-only",
  "http-header",
  "robots-txt",
  "sitemap",
]);

export const SeoAuditInputSchema = z.object({
  url: z.string().url(),
  mode: z.enum(["navigation", "snapshot"]).default("navigation"),
  device: z.enum(["mobile", "desktop"]).default("mobile"),
  categories: z
    .array(CategoryEnum)
    .default(["seo", "ssr-parity", "onpage-rich", "ai-geo"]),
  minSeverity: SeverityEnum.default("warning"),
  maxIssues: z.number().int().min(1).max(50).default(15),
  saveReport: z.boolean().default(true),
  noCache: z.boolean().default(false),
  outputDir: z.string().optional(),
  keyword: z
    .string()
    .min(1)
    .optional()
    .describe("Optional primary target keyword to score the page's article/content SEO quality."),
  lang: z
    .string()
    .min(2)
    .max(10)
    .optional()
    .describe("Optional content language code (e.g., vi, en, ja) used when keyword is provided."),
});

export const AuditIssueSummarySchema = z.object({
  issueId: z.string(),
  category: CategoryEnum,
  severity: SeverityEnum,
  weight: z.number().int().min(1).max(10),
  title: z.string(),
  affectedCount: z.number().int().min(1),
  renderOrigin: RenderOriginEnum.optional(),
  inlineEvidence: z.record(z.string(), z.unknown()).optional(),
  fix: z.string().max(220),
  inspectable: z.boolean(),
});

export const SeoAuditOutputSchema = z.object({
  auditId: z.string(),
  meta: z.object({
    finalUrl: z.string(),
    mode: z.enum(["navigation", "snapshot"]),
    device: z.enum(["mobile", "desktop"]),
    httpStatus: z.number().int().nullable(),
    redirectHops: z.number().int().min(0),
    siteType: SiteTypeEnum.optional(),
    durationMs: z.number().int().min(0),
  }),
  scores: z.record(CategoryEnum, z.number().int().min(0).max(100).nullable()),
  stats: z.object({
    passed: z.number().int().min(0),
    critical: z.number().int().min(0),
    warning: z.number().int().min(0),
    errors: z.number().int().min(0),
  }),
  issues: z.array(AuditIssueSummarySchema),
  runtimeErrors: z
    .array(
      z.object({
        issueId: z.string(),
        category: CategoryEnum,
        reason: z.string(),
        message: z.string(),
      })
    )
    .optional(),
  truncatedIssues: z.number().int().positive().optional(),
  artifacts: z
    .object({
      htmlReport: z.string(),
      jsonReport: z.string(),
    })
    .optional(),
  contentScore: ContentScoreOutputSchema.optional(),
});

export const InspectIssueInputSchema = z.object({
  auditId: z.string().min(1),
  issueId: z.string().min(1),
  groupByPattern: z.boolean().default(true),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(20).default(5),
  includeSnippet: z.boolean().default(true),
});

const DomSampleSchema = z.object({
  selector: z.string(),
  snippet: z.string().max(180).optional(),
  contextText: z.string().max(100).optional(),
  actual: z.record(z.string(), z.unknown()),
  expected: z.record(z.string(), z.unknown()),
});

export const InspectIssueOutputSchema = z.discriminatedUnion("evidenceType", [
  z.object({
    auditId: z.string(),
    issueId: z.string(),
    evidenceType: z.literal("dom"),
    totalItems: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
    hasMore: z.boolean(),
    groups: z.array(
      z.object({
        patternSelector: z.string(),
        count: z.number().int().min(1),
        codeHints: z.object({
          nearestIdsOrTestIds: z.array(z.string()).optional(),
          semanticClasses: z.array(z.string()).optional(),
          renderOrigin: RenderOriginEnum.optional(),
        }),
        samples: z.array(DomSampleSchema).max(3),
      })
    ),
  }),
  z.object({
    auditId: z.string(),
    issueId: z.string(),
    evidenceType: z.literal("ssr-diff"),
    totalItems: z.number().int().min(0),
    items: z.array(
      z.object({
        field: z.string(),
        diffKind: z.enum(["missing_in_ssr", "changed_by_js", "missing_in_csr"]),
        rawHtml: z.string().nullable(),
        renderedDom: z.string().nullable(),
        hydrationHint: z.string(),
      })
    ),
  }),
  z.object({
    auditId: z.string(),
    issueId: z.string(),
    evidenceType: z.literal("schema"),
    totalItems: z.number().int().min(0),
    items: z.array(
      z.object({
        schemaType: z.string(),
        scriptSelector: z.string(),
        violations: z.array(
          z.object({
            jsonPath: z.string(),
            rule: z.enum([
              "required_for_rich_result",
              "recommended",
              "invalid_type",
              "invalid_enum",
              "syntax_error",
              "deprecated_rich_result",
            ]),
            actual: z.unknown(),
            expected: z.string(),
          })
        ),
        excerpt: z.string().max(240),
      })
    ),
  }),
]);

export type SeoAuditInput = z.input<typeof SeoAuditInputSchema>;
export type ParsedSeoAuditInput = z.infer<typeof SeoAuditInputSchema>;
export type AuditIssueSummary = z.infer<typeof AuditIssueSummarySchema>;
export type SeoAuditOutput = z.infer<typeof SeoAuditOutputSchema>;
export type InspectIssueInput = z.input<typeof InspectIssueInputSchema>;
export type InspectIssueOutput = z.infer<typeof InspectIssueOutputSchema>;
