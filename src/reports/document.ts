import { z } from "zod";

const key = z.string().min(1);
const timestamp = z.string().datetime({ offset: true });
const dimensions = z.record(z.string(), z.union([z.string(), z.number().finite(), z.boolean()]));
const windowSchema = z.object({ start: timestamp, end: timestamp }).refine(
  ({ start, end }) => Date.parse(start) <= Date.parse(end),
  { message: "Observation window must start at or before its end." }
);

export const ReportTypeSchema = z.enum(["technical-audit", "wordpress-verification", "monthly", "executive-summary"]);
export const EngineSchema = z.enum(["audit", "crawl", "cwv", "gsc", "rank", "comparison", "content"]);
const SourceSchema = z.enum(["lighthouse", "seo-pro", "crawler", "cdp-lab", "crux", "gsc", "serper", "serpapi", "dataforseo", "audit-comparator", "content-heuristic"]);
const CoverageSchema = z.enum(["complete", "partial", "unavailable", "unknown"]);

const metricFields = z.object({
  key,
  label: key,
  source: SourceSchema,
  unit: z.enum(["count", "ms", "unitless", "score-100", "points", "position", "ratio"]),
  observedAt: timestamp.nullable(),
  window: windowSchema.nullable(),
  dimensions,
});

export const MetricObservationSchema = z.discriminatedUnion("availability", [
  metricFields.extend({ availability: z.literal("observed"), value: z.number().finite() }),
  metricFields.extend({ availability: z.enum(["missing", "unknown", "unsupported"]), value: z.null() }),
]);

const EvidenceSchema = z.object({ id: key, sourceRunId: key, label: key, detail: key });
const IssueSchema = z.object({
  ruleId: key,
  category: key,
  severity: z.enum(["critical", "warning", "info", "unknown"]),
  title: key,
  status: z.enum(["detected", "fixed", "regressed", "changed", "unverified"]),
  confidence: z.enum(["high", "medium", "low", "unknown"]),
  affectedCount: z.number().int().nonnegative().nullable(),
  affectedUrls: z.array(z.string()),
  evidenceIds: z.array(key),
  recommendedAction: key.nullable(),
});
const SectionSchema = z.object({
  id: key,
  kind: z.enum(["technical", "crawl", "cwv", "gsc", "rank", "ai-geo", "content", "comparison"]),
  title: key,
  sourceRunId: key,
  coverage: CoverageSchema,
  metrics: z.array(MetricObservationSchema),
  issues: z.array(IssueSchema),
  notes: z.array(key),
});

export const ReportMetadataSchema = z.object({
  id: key,
  type: ReportTypeSchema,
  project: z.object({ id: key.nullable(), site: key, name: key.nullable() }),
  branding: z.object({
    name: key.max(120).optional(),
    logo: z.string().max(1_400_000)
      .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
      .optional(),
  }).optional(),
  generatedAt: timestamp,
  scope: z.object({ targets: z.array(key), window: windowSchema.nullable() }),
});

export const ReportDocumentSchema = ReportMetadataSchema.extend({
  version: z.literal(1),
  coverage: CoverageSchema,
  sources: z.array(z.object({
    id: key, engine: EngineSchema, observedAt: timestamp.nullable(), window: windowSchema.nullable(),
    coverage: CoverageSchema, scope: dimensions,
  })).min(1),
  sections: z.array(SectionSchema).min(1),
  evidence: z.array(EvidenceSchema),
  recommendations: z.array(z.object({ issueRuleId: key, sourceRunId: key, action: key })),
  runtimeErrors: z.array(z.object({ sourceRunId: key, message: key, subject: key.optional() })),
}).superRefine((document, context) => {
  const sourceIds = new Set(document.sources.map(({ id }) => id));
  const sectionIds = new Set(document.sections.map(({ id }) => id));
  const evidenceById = new Map(document.evidence.map(item => [item.id, item.sourceRunId]));
  for (const [key, count, original] of [
    ["sources", sourceIds.size, document.sources.length],
    ["sections", sectionIds.size, document.sections.length],
    ["evidence", evidenceById.size, document.evidence.length],
  ] as const) {
    if (count !== original) context.addIssue({ code: "custom", path: [key], message: "Identifiers must be unique." });
  }
  for (const key of ["sections", "evidence", "recommendations", "runtimeErrors"] as const) {
    for (const [index, { sourceRunId }] of document[key].entries()) {
      if (!sourceIds.has(sourceRunId)) {
        context.addIssue({ code: "custom", path: [key, index, "sourceRunId"], message: "Unknown source run." });
      }
    }
  }
  for (const [index, section] of document.sections.entries()) {
    for (const [issueIndex, issue] of section.issues.entries()) {
      if (issue.evidenceIds.some(id => evidenceById.get(id) !== section.sourceRunId)) {
        context.addIssue({ code: "custom", path: ["sections", index, "issues", issueIndex, "evidenceIds"], message: "Evidence must reference the issue's source run." });
      }
    }
  }
});

export type ReportDocument = z.infer<typeof ReportDocumentSchema>;
export type ReportMetric = z.infer<typeof MetricObservationSchema>;
export type ReportIssue = z.infer<typeof IssueSchema>;
export type ReportSource = ReportDocument["sources"][number];
export type ReportSection = ReportDocument["sections"][number];
