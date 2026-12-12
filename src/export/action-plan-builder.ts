import type { GscAuditReport } from "../gsc/client.js";
import type { RankReportOutput } from "../schemas/rank.schema.js";
import type { ExportableAuditData, ExportableIssue } from "./extract-issues.js";

type PriorityTier = "P0" | "P1" | "P2" | "P3";

function assignPriority(issue: ExportableIssue): PriorityTier {
  if (issue.severity === "critical" && issue.weight >= 8) return "P0";
  if (issue.severity === "critical") return "P1";
  if (issue.severity === "warning" && issue.weight >= 5) return "P2";
  return "P3";
}

const TIER_META: Record<PriorityTier, { heading: string; sla: string }> = {
  P0: {
    heading: "### P0 — Critical Blockers (Fix Immediately)",
    sla: "Blocks crawling, indexing, SSR metadata, or Rich Results eligibility.",
  },
  P1: {
    heading: "### P1 — High Impact (Fix This Sprint)",
    sla: "Strong search/user risk affecting key templates.",
  },
  P2: {
    heading: "### P2 — Medium Optimization (Next Sprint)",
    sla: "Improves CTR, social sharing, E-E-A-T, or AI citability.",
  },
  P3: {
    heading: "### P3 — Low / Backlog",
    sla: "Polish and defense-in-depth improvements.",
  },
};

export function buildActionPlanReport(
  auditId: string,
  data: ExportableAuditData,
  gscReport?: GscAuditReport,
  rankReport?: RankReportOutput
): { markdown: string; rulesCount: number; resultsCount: number } {
  const buckets: Record<PriorityTier, ExportableIssue[]> = {
    P0: [],
    P1: [],
    P2: [],
    P3: [],
  };

  for (const issue of data.issues) {
    buckets[assignPriority(issue)].push(issue);
  }

  const lines: string[] = [
    "# Prioritized SEO Action Plan & Fix Kit",
    "",
    `- **Target URL:** ${data.url}`,
    `- **Baseline Audit ID:** \`${auditId}\` · **Device:** \`${data.device}\` · **Passed Audits:** ${data.passedCount}`,
    `- **Priority Counts:** P0 (${buckets.P0.length}) · P1 (${buckets.P1.length}) · P2 (${buckets.P2.length}) · P3 (${buckets.P3.length})`,
    "",
    "> **Note:** Category scores are triage heuristics (0-100), not official Google ranking signals. Track individual defects and verify fixes with `seo_compare_audits`.",
    "",
  ];

  let resultsCount = 0;

  if (data.issues.length === 0) {
    lines.push("✅ **No action items required at the selected severity threshold.**");
  } else {
    for (const tier of ["P0", "P1", "P2", "P3"] as const) {
      const list = buckets[tier];
      if (list.length === 0) continue;

      lines.push(TIER_META[tier].heading);
      lines.push(`*${TIER_META[tier].sla}*`, "");

      for (const issue of list) {
        resultsCount += Math.max(1, issue.groups.length);
        lines.push(
          `#### [${tier}] \`${issue.issueId}\` — ${issue.title} (${issue.category}, weight ${issue.weight}/10)`
        );
        lines.push(`- **Fix Guidance:** ${issue.description}`);
        if (issue.displayValue) {
          lines.push(`- **Observed Evidence:** ${issue.displayValue}`);
        }
        if (issue.groups.length > 0) {
          const topPatterns = issue.groups
            .slice(0, 4)
            .map((g) => `\`${g.patternSelector}\` (×${g.count})`)
            .join(", ");
          lines.push(`- **Affected Patterns:** ${topPatterns}`);
        }
        lines.push(
          `- **How to Verify:** Run \`seo-web audit "${data.url}"\` then \`seo-web compare ${auditId} <newAuditId> --fail-on-regression\`.`
        );
        lines.push("");
      }
    }
  }

  if (gscReport) {
    const inspected = gscReport.summary.urlsInspected;
    const indexedCount = Math.max(0, inspected - gscReport.summary.notIndexedUrlsCount);
    const coverageRatio =
      inspected > 0 ? `${Math.round((indexedCount / inspected) * 100)}% (${indexedCount}/${inspected})` : "N/A";

    lines.push(
      "---",
      "",
      "## GSC Indexing & Invalid Items Fix Matrix",
      "",
      `- **Property:** \`${gscReport.siteUrl}\` · **Index Coverage Ratio:** ${coverageRatio} · **Not Indexed:** ${gscReport.summary.notIndexedUrlsCount} · **Invalid Item Groups:** ${gscReport.summary.invalidItemGroupsCount}`,
      ""
    );

    if (gscReport.cannibalization.length > 0) {
      lines.push(
        "### Keyword Cannibalization Guard (Verify Ownership Before Title/H1 Edits)",
        "",
        "| Query | Total Impressions | Competing Pages (Top Clicks/Impressions Owner First) |",
        "| :--- | ---: | :--- |"
      );
      for (const c of gscReport.cannibalization.slice(0, 10)) {
        const totalImpressions = c.urls.reduce((sum, u) => sum + u.impressions, 0);
        const owners = c.urls
          .slice(0, 3)
          .map((u) => `\`${u.url}\` (${u.clicks}c/${u.impressions}i, pos ${u.position.toFixed(1)})`)
          .join("<br>");
        lines.push(`| \`${c.query}\` | ${totalImpressions} | ${owners} |`);
      }
      lines.push("");
    }

    if (gscReport.notIndexedGroups.length > 0) {
      lines.push(
        "### Pages Aren't Indexed",
        "",
        "| Priority | Coverage State | URLs | Impressions | First Fix Action |",
        "| :--- | :--- | ---: | ---: | :--- |"
      );
      for (const g of gscReport.notIndexedGroups) {
        lines.push(
          `| **${g.remediation.priority}** | ${g.coverageState} | ${g.count} | ${g.totalImpressions} | ${g.remediation.fixSteps[0] ?? ""} |`
        );
      }
      lines.push("");
    }

    if (gscReport.invalidItemGroups.length > 0) {
      lines.push(
        "### Rich Results — Items Are Invalid",
        "",
        "| Priority | Type | Severity | Issue Message | URLs | Impressions |",
        "| :--- | :--- | :--- | :--- | ---: | ---: |"
      );
      for (const inv of gscReport.invalidItemGroups) {
        lines.push(
          `| **${inv.remediation.priority}** | \`${inv.richResultType}\` | ${inv.severity} | ${inv.issueMessage} | ${inv.count} | ${inv.totalImpressions} |`
        );
      }
      lines.push("");
    }

    lines.push(`> ${gscReport.note}`, "");
  }

  if (rankReport) {
    lines.push(
      "## Keyword Ranking & Striking Distance Opportunities",
      "",
      `- **Domain:** \`${rankReport.domain}\` · **Window:** ${rankReport.days}d · **Snapshots:** ${rankReport.snapshotsCount}`,
      `- **Summary:** Top 3 (${rankReport.summary.top3Count}) · Top 10 (${rankReport.summary.top10Count}) · Striking Distance 4-20 (${rankReport.summary.strikingDistanceCount}) · Declining (${rankReport.summary.declinedCount}) · AI Overview Cited (${rankReport.summary.aiOverviewCitedCount})`,
      ""
    );

    if (rankReport.strikingDistance.length > 0) {
      lines.push(
        "### Striking Distance Keywords (Positions 4-20 — High ROI Quick Wins)",
        "",
        "| Keyword | Live SERP Pos | GSC Avg Pos | Delta | Target URL |",
        "| :--- | ---: | ---: | ---: | :--- |"
      );
      for (const item of rankReport.strikingDistance.slice(0, 15)) {
        const live = item.liveSerpPosition !== null ? String(item.liveSerpPosition) : "—";
        const gsc = item.gscAvgPosition !== null ? String(item.gscAvgPosition) : "—";
        const delta =
          item.delta !== null ? (item.delta > 0 ? `+${item.delta}` : String(item.delta)) : "—";
        lines.push(`| \`${item.keyword}\` | ${live} | ${gsc} | ${delta} | ${item.url ? `\`${item.url}\`` : "—"} |`);
      }
      lines.push("");
    }
  }

  if (data.runtimeErrors.length > 0) {
    lines.push("### ⚠️ Unscored Runtime Errors (Do Not Patch Code)", "");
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
