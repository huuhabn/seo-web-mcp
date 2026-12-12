import { z } from "zod";
import { SeverityEnum } from "./audit.schema.js";

export const ExportFormatEnum = z.enum(["sarif", "markdown", "action-plan", "html"]);

export const ExportReportInputSchema = z.object({
  auditId: z.string().min(1).describe("Cached auditId from seo_lighthouse_audit."),
  format: ExportFormatEnum.describe(
    "Export format: sarif (GitHub Code Scanning), markdown (PR checklist), action-plan (P0-P3 prioritized fix kit), or html."
  ),
  minSeverity: SeverityEnum.default("warning"),
  sourceFile: z
    .string()
    .optional()
    .describe(
      "Repo-relative file path for SARIF annotations (e.g., src/app/layout.tsx)."
    ),
  gscReportPath: z
    .string()
    .optional()
    .describe("Optional path to a saved GSC audit JSON to embed a GSC Indexing & Invalid Items Fix Matrix in action-plan."),
  rankReportPath: z
    .string()
    .optional()
    .describe("Optional path to a saved seo_rank_report JSON to embed Keyword Ranking & Striking Distance Opportunities in action-plan."),
  outputPath: z.string().optional(),
  includeContent: z.boolean().default(false),
});

export const ExportReportOutputSchema = z.object({
  auditId: z.string(),
  format: ExportFormatEnum,
  outputPath: z.string(),
  bytes: z.number().int().min(0),
  rulesExported: z.number().int().min(0),
  resultsExported: z.number().int().min(0),
  content: z.string().optional(),
});

export type ExportReportInput = z.input<typeof ExportReportInputSchema>;
export type ExportReportOutput = z.infer<typeof ExportReportOutputSchema>;
