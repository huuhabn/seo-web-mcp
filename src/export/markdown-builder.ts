import type {
  ExportableAuditData,
  ExportableIssue,
  Severity,
} from "./extract-issues.js";

function formatScoreBadge(score: number | null | undefined): string {
  if (score === null || score === undefined) return "⚪ N/A (Error)";
  if (score >= 90) return `🟢 **${score}**/100`;
  if (score >= 50) return `🟡 **${score}**/100`;
  return `🔴 **${score}**/100`;
}

function escapeInlineCode(text: string): string {
  return text.replace(/`/g, "'");
}

function renderIssueChecklistItem(issue: ExportableIssue): string {
  const countBadge =
    issue.affectedCount > 1 ? ` — *${issue.affectedCount} items*` : "";
  const lines: string[] = [
    `- [ ] **\`${issue.issueId}\`** (${issue.category}): ${issue.title}${countBadge}`,
    `  > ${issue.description}`,
  ];

  if (issue.groups.length > 0) {
    lines.push("  <details>");
    lines.push(
      `  <summary>Inspect ${issue.groups.length} component pattern(s)</summary>`
    );
    lines.push("");

    for (const g of issue.groups.slice(0, 8)) {
      const classes =
        g.semanticClasses.length > 0
          ? ` · classes: \`${g.semanticClasses.join("`, `")}\``
          : "";
      lines.push(
        `  - \`${escapeInlineCode(g.patternSelector)}\` (×${g.count})${classes}`
      );
      if (g.sampleSnippet) {
        lines.push(`    \`\`\`html\n    ${g.sampleSnippet}\n    \`\`\``);
      }
    }

    if (issue.groups.length > 8) {
      lines.push(`  - *...and ${issue.groups.length - 8} more pattern groups.*`);
    }
    lines.push("  </details>");
  } else if (issue.displayValue) {
    lines.push(`  - **Observed:** ${issue.displayValue}`);
  }

  return lines.join("\n");
}

export function buildMarkdownChecklist(
  auditId: string,
  data: ExportableAuditData
): { markdown: string; rulesCount: number; resultsCount: number } {
  const lines: string[] = [
    `## SEO Audit Checklist`,
    "",
    `- **URL:** ${data.url}`,
    `- **Audit ID:** \`${auditId}\` · **Device:** \`${data.device}\` · **Passed Audits:** ${data.passedCount}`,
    "",
    "| Category | Score |",
    "| :--- | :--- |",
  ];

  for (const [category, score] of Object.entries(data.scores)) {
    lines.push(`| \`${category}\` | ${formatScoreBadge(score)} |`);
  }

  lines.push("");

  const sections: Array<{ severity: Severity; heading: string }> = [
    { severity: "critical", heading: "### 🔴 Critical Issues" },
    { severity: "warning", heading: "### 🟡 Warnings" },
    { severity: "info", heading: "### 🔵 Info" },
  ];

  let resultsCount = 0;

  if (data.issues.length === 0) {
    lines.push("✅ **No failed SEO checks at the selected severity threshold.**");
  } else {
    for (const sec of sections) {
      const bucket = data.issues.filter((i) => i.severity === sec.severity);
      if (bucket.length === 0) continue;

      lines.push(sec.heading, "");
      for (const issue of bucket) {
        lines.push(renderIssueChecklistItem(issue));
        resultsCount += Math.max(1, issue.groups.length);
      }
      lines.push("");
    }
  }

  if (data.runtimeErrors.length > 0) {
    lines.push("### ⚠️ Runtime Errors (Not Scored)", "");
    for (const err of data.runtimeErrors) {
      lines.push(`- \`${err.issueId}\` (${err.category}): ${err.message}`);
    }
    lines.push("");
  }

  return {
    markdown: lines.join("\n"),
    rulesCount: data.issues.length,
    resultsCount,
  };
}
