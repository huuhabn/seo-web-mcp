import type {
  ContentBriefOutput,
  ContentScoreOutput,
  ContentTrendsOutput,
} from "../schemas/content.schema.js";
import type { DoctorOutput } from "../schemas/doctor.schema.js";
import type { RankCheckOutput, RankReportOutput } from "../schemas/rank.schema.js";

function isColorEnabled(): boolean {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR && process.env.TERM !== "dumb";
}

function ansi(code: string, text: string, color = isColorEnabled()): string {
  return color ? `\x1b[${code}m${text}\x1b[0m` : text;
}

const c = {
  bold: (s: string) => ansi("1", s),
  dim: (s: string) => ansi("2", s),
  cyan: (s: string) => ansi("36", s),
  green: (s: string) => ansi("32", s),
  yellow: (s: string) => ansi("33", s),
  red: (s: string) => ansi("31", s),
  magenta: (s: string) => ansi("35", s),
};

export function shouldPrintJson(explicitJson?: boolean): boolean {
  if (explicitJson) return true;
  return !process.stdout.isTTY || process.env.TERM === "dumb";
}

export function printCliOutput<T>(
  data: T,
  renderPretty: (data: T) => string,
  opts: { json?: boolean } = {}
): void {
  if (shouldPrintJson(opts.json)) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }
  process.stdout.write(`${renderPretty(data)}\n`);
}

function scoreBar(score: number | null, width = 14): string {
  if (score === null || !Number.isFinite(score)) return c.dim("N/A (runtime error)");
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const filled = Math.round((clamped / 100) * width);
  const bar = `${"█".repeat(filled)}${"░".repeat(width - filled)}`;
  const colored =
    clamped >= 85 ? c.green(bar) : clamped >= 65 ? c.yellow(bar) : c.red(bar);
  return `${colored} ${c.bold(String(clamped))}/100`;
}

function formatDelta(delta: number | null): string {
  if (delta === null || delta === 0) return c.dim("—");
  if (delta > 0) return c.green(`▲ +${delta}`);
  return c.red(`▼ ${delta}`);
}

export function renderDoctorUi(doc: DoctorOutput): string {
  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web doctor"))} ${c.dim(`v${doc.version} · Node ${doc.nodeVersion}`)}`,
    `${c.dim("Data dir:")} ${doc.dataDir}`,
    "",
  ];

  for (const chk of doc.checks) {
    const badge =
      chk.status === "ok"
        ? c.green("✔ OK  ")
        : chk.status === "warn"
          ? c.yellow("⚠ WARN")
          : c.red("✖ FAIL");
    lines.push(`  ${badge}  ${c.bold(chk.name.padEnd(16))} ${chk.detail}`);
  }

  lines.push(
    "",
    doc.ready
      ? c.green("✔ Runtime is ready.")
      : c.red("✖ Runtime has failing checks. Fix items marked FAIL above.")
  );
  return lines.join("\n");
}

export function renderRankCheckUi(res: RankCheckOutput): string {
  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web rank check"))} ${c.bold(res.domain)} ${c.dim(`(${res.providerUsed} · ${res.country}/${res.lang} · ${res.device})`)}`,
    `${c.dim("Credits:")} ${res.estimatedCredits} · ${c.dim("Cache hits:")} ${res.cacheHits} · ${c.dim("Live queries:")} ${res.liveQueriesExecuted}${res.dryRun ? c.yellow(" [DRY-RUN]") : ""}`,
    "",
  ];

  if (res.results.length > 0) {
    lines.push(
      `  ${c.dim("Keyword".padEnd(30))} ${c.dim("Live".padStart(5))} ${c.dim("GSC".padStart(6))} ${c.dim("Delta".padStart(7))}  ${c.dim("AIO")}  ${c.dim("URL")}`
    );
    lines.push(`  ${c.dim("─".repeat(76))}`);
    for (const r of res.results) {
      const kw = r.keyword.slice(0, 29).padEnd(30);
      const live = (r.liveSerpPosition !== null ? `#${r.liveSerpPosition}` : "—").padStart(5);
      const gsc = (r.gscAvgPosition !== null ? String(r.gscAvgPosition) : "—").padStart(6);
      const delta = formatDelta(r.delta).padStart(7);
      const aio = r.serpFeatures?.aiOverviewCited ? c.green("YES") : c.dim("no ");
      const url = r.url ? c.dim(r.url) : c.dim("—");
      lines.push(`  ${kw} ${live} ${gsc} ${delta}  ${aio}  ${url}`);
    }
  }

  if (res.runtimeErrors.length > 0) {
    lines.push("", c.red(`⚠ Runtime Errors (${res.runtimeErrors.length}):`));
    for (const err of res.runtimeErrors) {
      lines.push(`  - [${err.provider}] ${err.keyword ? `"${err.keyword}": ` : ""}${err.message}`);
    }
  }

  if (res.snapshotPath) {
    lines.push("", `${c.dim("Snapshot saved:")} ${res.snapshotPath}`);
  }
  return lines.join("\n");
}

export function renderRankReportUi(rep: RankReportOutput): string {
  const s = rep.summary;
  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web rank report"))} ${c.bold(rep.domain)} ${c.dim(`(${rep.days}d · ${rep.snapshotsCount} snapshot(s))`)}`,
    `  ${c.bold("Top 3:")} ${c.green(String(s.top3Count))}  ·  ${c.bold("Top 10:")} ${c.cyan(String(s.top10Count))}  ·  ${c.bold("Striking (4-20):")} ${c.yellow(String(s.strikingDistanceCount))}  ·  ${c.bold("Declining:")} ${c.red(String(s.declinedCount))}  ·  ${c.bold("AIO Cited:")} ${c.magenta(String(s.aiOverviewCitedCount))}`,
    "",
  ];

  if (rep.strikingDistance.length > 0) {
    lines.push(c.bold("  Striking Distance Opportunities (Positions 4–20):"));
    for (const item of rep.strikingDistance.slice(0, 10)) {
      const pos = item.liveSerpPosition ?? item.gscAvgPosition ?? "—";
      lines.push(`    #${String(pos).padEnd(4)} ${item.keyword.padEnd(30)} ${formatDelta(item.delta)}  ${c.dim(item.url ?? "")}`);
    }
    lines.push("");
  }

  if (rep.shareOfVoice.length > 0) {
    lines.push(c.bold("  Competitor Share of Voice:"));
    for (const sov of rep.shareOfVoice) {
      lines.push(
        `    ${sov.domain.padEnd(24)} Top3:${String(sov.top3Count).padStart(3)}  Top10:${String(sov.top10Count).padStart(3)}  Top20:${String(sov.top20Count).padStart(3)}  Score:${c.cyan(String(sov.visibilityScore))}`
      );
    }
  }

  if (rep.cannibalized.length > 0) {
    lines.push("", c.yellow(`  ⚠ GSC Cannibalization (${rep.cannibalized.length} queries):`));
    for (const cg of rep.cannibalized.slice(0, 5)) {
      lines.push(`    - "${cg.query}" (${cg.urls.length} competing URLs)`);
    }
  }
  return lines.join("\n");
}

export function renderContentBriefUi(brief: ContentBriefOutput): string {
  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web content brief"))} "${c.bold(brief.keyword)}" ${c.dim(`(${brief.country}/${brief.lang} · source: ${brief.serpSource})`)}`,
    `  ${c.bold("Intent:")} ${brief.searchIntent}  ·  ${c.bold("Target Words:")} ${brief.targetWordCount.min}–${brief.targetWordCount.max} ${c.green(`(rec: ${brief.targetWordCount.recommended})`)}`,
  ];

  if (brief.isMultilingualSite) {
    const langs = brief.detectedLanguages.map((d) => d.lang).join(", ") || "multi";
    lines.push(`  ${c.magenta("🌐 Multilingual Site Detected:")} ${langs}`);
  }

  lines.push("", c.bold("  Recommended Outline:"));
  for (const h of brief.headingOutline.slice(0, 14)) {
    const indent = h.level === "H1" ? "  " : h.level === "H2" ? "    " : "      ";
    lines.push(`${indent}${c.cyan(h.level)} ${h.text}`);
  }

  if (brief.paaQuestions.length > 0) {
    lines.push("", c.bold("  People Also Ask (PAA):"));
    for (const q of brief.paaQuestions.slice(0, 6)) {
      lines.push(`    ? ${q}`);
    }
  }

  if (brief.internalLinkCandidates.length > 0) {
    lines.push("", c.bold("  Internal Link Candidates:"));
    for (const u of brief.internalLinkCandidates.slice(0, 6)) {
      lines.push(`    → ${c.dim(u)}`);
    }
  }

  if (brief.runtimeErrors.length > 0) {
    lines.push("", c.yellow(`  ⚠ Warnings: ${brief.runtimeErrors.join(" | ")}`));
  }
  return lines.join("\n");
}

export function renderContentScoreUi(res: ContentScoreOutput): string {
  const gradeColor =
    res.grade === "A"
      ? c.green
      : res.grade === "B"
        ? c.cyan
        : res.grade === "C"
          ? c.yellow
          : c.red;

  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web content score"))} "${c.bold(res.keyword)}"`,
    `  ${c.bold("Readiness:")} ${scoreBar(res.score)}  ${c.bold("Grade:")} ${gradeColor(`[${res.grade}]`)}`,
    `  ${c.dim("Words:")} ${res.metrics.wordCount} · ${c.dim("Density:")} ${res.metrics.keywordDensityPct}% · ${c.dim("H1/H2/H3:")} ${res.metrics.h1Count}/${res.metrics.h2Count}/${res.metrics.h3Count} · ${c.dim("IntLinks:")} ${res.metrics.internalLinksCount}`,
    "",
  ];

  for (const chk of res.checks) {
    const icon = chk.passed ? c.green("✔") : chk.severity === "critical" ? c.red("✖") : c.yellow("⚠");
    lines.push(`  ${icon} ${chk.id.padEnd(20)} ${chk.detail}`);
  }

  if (res.fixes.length > 0) {
    lines.push("", c.yellow("  Prioritized Fixes:"));
    for (const f of res.fixes) {
      lines.push(`    • ${f}`);
    }
  }
  return lines.join("\n");
}

export function renderContentTrendsUi(res: ContentTrendsOutput): string {
  const lines: string[] = [
    "",
    `${c.bold(c.cyan("seo-web content trends"))} "${c.bold(res.topic)}" ${c.dim(`(${res.country}/${res.lang} · category: ${res.category})`)}`,
    "",
  ];
  if (res.topics.length === 0) {
    lines.push(c.yellow("  No trending topics found."));
  } else {
    res.topics.forEach((t, idx) => {
      const num = String(idx + 1).padStart(2);
      const src = c.dim(`[${t.source}${t.publisher ? ` · ${t.publisher}` : ""}]`);
      lines.push(`  ${c.cyan(`${num}.`)} ${c.bold(t.title)} ${src}`);
      lines.push(`      ${c.dim("Angle:")} ${t.suggestedAngle}`);
      if (t.url) lines.push(`      ${c.dim(t.url)}`);
    });
  }
  if (res.runtimeErrors.length > 0) {
    lines.push("", c.yellow(`  ⚠ Warnings: ${res.runtimeErrors.join(" | ")}`));
  }
  return lines.join("\n");
}

export function renderGenericSummaryUi(title: string, data: unknown): string {
  return `\n${c.bold(c.cyan(title))}\n${JSON.stringify(data, null, 2)}`;
}
