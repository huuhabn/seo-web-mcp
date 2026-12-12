import { z } from "zod";
import { CategoryEnum, SeverityEnum } from "./audit.schema.js";

export const BaselineIssueRecordSchema = z.object({
  issueId: z.string(),
  category: CategoryEnum,
  title: z.string(),
  severity: SeverityEnum,
  affectedCount: z.number().int().min(1),
});

export const BaselineSnapshotSchema = z.object({
  branch: z.string().min(1),
  commitSha: z.string().nullable(),
  savedAt: z.string(),
  auditId: z.string(),
  url: z.string(),
  device: z.string(),
  scores: z.record(CategoryEnum, z.number().int().min(0).max(100).nullable()),
  failedIssues: z.array(BaselineIssueRecordSchema),
});

export const BaselineToolInputSchema = z.object({
  action: z.enum(["save", "diff", "list"]),
  auditId: z
    .string()
    .optional()
    .describe("Audit ID to save (for action=save) or target auditId to compare (for action=diff)."),
  branch: z
    .string()
    .optional()
    .describe("Git branch name for the baseline (auto-detected if omitted; defaults to 'main' for diff)."),
  baselineDir: z
    .string()
    .optional()
    .describe("Directory storing baseline snapshots (defaults to .seo-check/baselines)."),
});

export type BaselineSnapshot = z.infer<typeof BaselineSnapshotSchema>;
export type BaselineToolInput = z.input<typeof BaselineToolInputSchema>;
