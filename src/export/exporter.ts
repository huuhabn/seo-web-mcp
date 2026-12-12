import fs from "node:fs/promises";
import path from "node:path";
import type { GscAuditReport } from "../gsc/client.js";
import type { RankReportOutput } from "../schemas/rank.schema.js";
import { loadAuditLhr, resolveAuditDir } from "../lighthouse/store.js";
import {
  ExportReportInputSchema,
  ExportReportOutputSchema,
  type ExportReportInput,
  type ExportReportOutput,
} from "../schemas/export.schema.js";
import { buildActionPlanReport } from "./action-plan-builder.js";
import { extractExportableAudit } from "./extract-issues.js";
import { buildMarkdownChecklist } from "./markdown-builder.js";
import { buildSarifReport } from "./sarif-builder.js";

const DEFAULT_FILENAMES = {
  sarif: "report.sarif",
  markdown: "report.md",
  "action-plan": "ACTION-PLAN.md",
  html: "report.html",
} as const;

export async function exportSeoReport(
  rawInput: ExportReportInput,
  baseDir?: string
): Promise<ExportReportOutput> {
  const input = ExportReportInputSchema.parse(rawInput);
  const auditDir = resolveAuditDir(input.auditId, baseDir);
  const targetPath =
    input.outputPath ?? path.join(auditDir, DEFAULT_FILENAMES[input.format]);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });

  if (input.format === "html") {
    const cachedHtmlPath = path.join(auditDir, "report.html");
    const htmlContent = await fs.readFile(cachedHtmlPath, "utf-8").catch(() => {
      throw new Error(
        `HTML report not found for "${input.auditId}". Ensure saveReport=true when running seo_lighthouse_audit.`
      );
    });

    if (path.resolve(targetPath) !== path.resolve(cachedHtmlPath)) {
      await fs.writeFile(targetPath, htmlContent, "utf-8");
    }

    const output: ExportReportOutput = {
      auditId: input.auditId,
      format: "html",
      outputPath: targetPath,
      bytes: Buffer.byteLength(htmlContent, "utf-8"),
      rulesExported: 0,
      resultsExported: 0,
      ...(input.includeContent ? { content: htmlContent } : {}),
    };
    return ExportReportOutputSchema.parse(output);
  }

  const lhr = await loadAuditLhr(input.auditId, baseDir);
  const extracted = extractExportableAudit(lhr, input.minSeverity);

  let serialized: string;
  let rulesExported: number;
  let resultsExported: number;

  if (input.format === "sarif") {
    const built = buildSarifReport(extracted, { sourceFile: input.sourceFile });
    serialized = JSON.stringify(built.sarif, null, 2);
    rulesExported = built.rulesCount;
    resultsExported = built.resultsCount;
  } else if (input.format === "action-plan") {
    let gscReport: GscAuditReport | undefined;
    if (input.gscReportPath) {
      const rawGsc = await fs.readFile(input.gscReportPath, "utf-8");
      gscReport = JSON.parse(rawGsc) as GscAuditReport;
    }
    let rankReport: RankReportOutput | undefined;
    if (input.rankReportPath) {
      const rawRank = await fs.readFile(input.rankReportPath, "utf-8");
      rankReport = JSON.parse(rawRank) as RankReportOutput;
    }
    const built = buildActionPlanReport(input.auditId, extracted, gscReport, rankReport);
    serialized = built.markdown;
    rulesExported = built.rulesCount;
    resultsExported = built.resultsCount;
  } else {
    const built = buildMarkdownChecklist(input.auditId, extracted);
    serialized = built.markdown;
    rulesExported = built.rulesCount;
    resultsExported = built.resultsCount;
  }

  await fs.writeFile(targetPath, serialized, "utf-8");

  const output: ExportReportOutput = {
    auditId: input.auditId,
    format: input.format,
    outputPath: targetPath,
    bytes: Buffer.byteLength(serialized, "utf-8"),
    rulesExported,
    resultsExported,
    ...(input.includeContent ? { content: serialized } : {}),
  };

  return ExportReportOutputSchema.parse(output);
}
