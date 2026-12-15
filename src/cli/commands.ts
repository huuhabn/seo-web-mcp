import crypto from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { Command } from "commander";
import type { z } from "zod";
import {
  diffAgainstSeoBaseline,
  listSeoBaselines,
  saveSeoBaseline,
} from "../baseline/manager.js";
import { browserPool } from "../browser/browser-pool.js";
import { buildContentBrief } from "../content/brief-builder.js";
import { scoreArticleContent } from "../content/scorer.js";
import { discoverContentTrends } from "../content/trends-researcher.js";
import { runSeoCrawlAudit } from "../crawl/analyzer.js";
import { runSeoCwvTrace } from "../cwv/trace-runner.js";
import { exportSeoReport } from "../export/exporter.js";
import {
  buildGscOAuthAuthorizeUrl,
  exchangeGscOAuthCode,
  isLocalHttpRedirectUri,
  waitForGscOAuthCallback,
} from "../gsc/auth.js";
import {
  runGscAuditIssues,
  runGscInspectUrls,
  runGscSitemaps,
} from "../gsc/client.js";
import { runSeoLighthouseAudit } from "../lighthouse/runner.js";
import { startMcpServer } from "../mcp/server.js";
import { compareSeoAudits } from "../normalizer/comparator.js";
import { inspectSeoIssue } from "../normalizer/inspector.js";
import { buildRankReport, runRankCheck } from "../rank/analyzer.js";
import { parseReportInput } from "../reports/adapters.js";
import { exportUnifiedReport, REPORT_FORMATS } from "../reports/export.js";
import { CategoryEnum } from "../schemas/audit.schema.js";
import type { RankDevice, RankProvider } from "../schemas/rank.schema.js";
import { runWordPressRestAction } from "../wordpress/client.js";
import { runSeoDoctor } from "./doctor.js";
import { loadEnv, resolveTargetEnvFile, upsertEnvFile } from "../utils/env.js";
import { PACKAGE_VERSION } from "../utils/version.js";
import { withCliProgress } from "./progress.js";
import {
  printCliOutput,
  renderContentBriefUi,
  renderContentScoreUi,
  renderContentTrendsUi,
  renderDoctorUi,
  renderRankCheckUi,
  renderRankReportUi,
} from "./ui.js";
import {
  runSetupCommand,
  type PackageManagerChoice,
  type SetupTarget,
} from "./setup.js";

function openBrowserBestEffort(url: string): void {
  try {
    const cmd =
      process.platform === "darwin"
        ? "open"
        : process.platform === "win32"
          ? "cmd"
          : "xdg-open";
    const args =
      process.platform === "win32" ? ["/c", "start", "", url] : [url];
    const child = spawn(cmd, args, {
      detached: true,
      stdio: "ignore",
    });
    child.on("error", () => {
      // Ignore if no desktop browser opener is available (e.g. headless/SSH).
    });
    child.unref();
  } catch {
    // Ignore spawn errors; the user can still open the printed URL manually.
  }
}

function printManualGscLoginInstructions(url: string): void {
  process.stdout.write(
    `1. Open this URL in your browser and grant Search Console access:\n\n${url}\n\n2. Copy the "code" query parameter and run:\n   seo-web gsc login --code "<CODE>"\n`
  );
}

type SeoCategory = z.infer<typeof CategoryEnum>;

export function createCliProgram(): Command {
  loadEnv();
  const program = new Command();

  program
    .name("seo-web")
    .description(
      "SEO Check MCP Server & CI/CD CLI powered by Lighthouse 13 + SEO Pro + WordPress + GSC"
    )
    .version(PACKAGE_VERSION)
    .option("--env-file <path>", "Load environment variables from a specific .env file")
    .option("-q, --quiet", "Suppress CLI progress indicators on stderr", false)
    .option("--json", "Force raw JSON output even in interactive TTY", false);

  const isQuiet = () => Boolean(program.opts<{ quiet?: boolean }>().quiet);
  const isJson = () => Boolean(program.opts<{ json?: boolean }>().json);

  program.hook("preAction", () => {
    const { envFile } = program.opts<{ envFile?: string }>();
    if (envFile) {
      loadEnv({ envFile, override: true });
    }
  });

  program
    .command("serve", { isDefault: true })
    .description("Start MCP server over stdio")
    .option("--slim", "Only expose core audit and inspect tools", false)
    .action(async (opts: { slim: boolean }) => {
      await startMcpServer({ slim: opts.slim });
    });

  program
    .command("audit <url>")
    .description("Run SEO Lighthouse + SEO Pro audit (SSR parity, Rich Results, Media, AI/GEO)")
    .option("-d, --device <device>", "mobile | desktop", "mobile")
    .option("-m, --mode <mode>", "navigation | snapshot", "navigation")
    .option(
      "-c, --categories <list>",
      "Comma-separated categories: seo,ssr-parity,onpage-rich,ai-geo,a11y,best-practices",
      "seo,ssr-parity,onpage-rich,ai-geo"
    )
    .option("--min-score <score>", "Fail if SEO score is below threshold", "0")
    .option("--no-cache", "Bypass in-memory HTTP cache for robots.txt/llms.txt/og:image")
    .option("-k, --keyword <keyword>", "Target keyword to also score page article/content SEO quality")
    .option("--lang <lang>", "Content language code (vi, en, ja...) used with --keyword", "vi")
    .option(
      "--fail-on-critical",
      "Exit with code 1 if critical issues exist",
      false
    )
    .action(
      async (
        url: string,
        opts: {
          device: "mobile" | "desktop";
          mode: "navigation" | "snapshot";
          categories: string;
          minScore: string;
          keyword?: string;
          lang: string;
          failOnCritical: boolean;
          cache: boolean;
        }
      ) => {
        try {
          const parsedCategories = opts.categories
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((c) => CategoryEnum.parse(c)) as SeoCategory[];

          const result = await withCliProgress(
            `Auditing ${url} (${opts.device}, ${opts.mode})`,
            (progress) =>
              runSeoLighthouseAudit(
                {
                  url,
                  device: opts.device,
                  mode: opts.mode,
                  categories: parsedCategories,
                  minSeverity: "warning",
                  maxIssues: 25,
                  saveReport: true,
                  noCache: opts.cache === false,
                  keyword: opts.keyword,
                  lang: opts.lang,
                },
                { onProgress: (msg) => progress.update(msg) }
              ),
            { quiet: isQuiet() }
          );

          process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

          const minScore = Number(opts.minScore);
          const seoScore = result.scores.seo ?? 0;
          const failedCritical =
            opts.failOnCritical && result.stats.critical > 0;

          if (seoScore < minScore || failedCritical) {
            process.exitCode = 1;
          }
        } finally {
          await browserPool.close();
        }
      }
    );

  program
    .command("inspect <auditId> <issueId>")
    .description("Inspect grouped DOM, SSR-diff, or Schema evidence from a cached auditId")
    .option("-p, --page <page>", "Page number", "1")
    .action(
      async (auditId: string, issueId: string, opts: { page: string }) => {
        const result = await withCliProgress(
          `Inspecting ${issueId} in ${auditId}`,
          () =>
            inspectSeoIssue({
              auditId,
              issueId,
              groupByPattern: true,
              page: Number(opts.page),
              pageSize: 5,
              includeSnippet: true,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      }
    );

  program
    .command("compare <baselineAuditId> <targetAuditId>")
    .description(
      "Compare score deltas and issue regressions between two cached audits"
    )
    .option(
      "--fail-on-regression",
      "Exit with code 1 if any regression is detected",
      false
    )
    .action(
      async (
        baselineAuditId: string,
        targetAuditId: string,
        opts: { failOnRegression: boolean }
      ) => {
        const result = await withCliProgress(
          `Comparing ${baselineAuditId} vs ${targetAuditId}`,
          () =>
            compareSeoAudits({
              baselineAuditId,
              targetAuditId,
              maxItemsPerBucket: 15,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        if (opts.failOnRegression && result.summary.regressedCount > 0) {
          process.exitCode = 1;
        }
      }
    );

  program
    .command("cwv <url>")
    .description(
      "Measure LCP 4-phase breakdown, CLS culprits, optional Lab INP, and optional CrUX field data"
    )
    .option("-d, --device <device>", "mobile | desktop", "mobile")
    .option("-n, --network <preset>", "none | fast-4g | slow-4g", "slow-4g")
    .option("--cpu <rate>", "CPU slowdown multiplier (1-6)", "4")
    .option("--inp", "Run safe synthetic interactions to measure Lab INP", false)
    .option(
      "--crux",
      "Include Google CrUX p75 field data (requires CRUX_API_KEY)",
      false
    )
    .option(
      "--save-trace",
      "Save raw CDP trace JSON for Chrome DevTools",
      false
    )
    .option(
      "--max-lcp <ms>",
      "Exit with code 1 if lab LCP exceeds threshold",
      "0"
    )
    .action(
      async (
        url: string,
        opts: {
          device: "mobile" | "desktop";
          network: "none" | "fast-4g" | "slow-4g";
          cpu: string;
          inp: boolean;
          crux: boolean;
          saveTrace: boolean;
          maxLcp: string;
        }
      ) => {
        try {
          const result = await withCliProgress(
            `Tracing Core Web Vitals for ${url} (${opts.device}, ${opts.network})`,
            () =>
              runSeoCwvTrace({
                url,
                device: opts.device,
                networkThrottle: opts.network,
                cpuSlowdown: Number(opts.cpu),
                measureInp: opts.inp,
                includeCrux: opts.crux,
                saveTrace: opts.saveTrace,
              }),
            { quiet: isQuiet() }
          );
          process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

          const maxLcp = Number(opts.maxLcp);
          if (maxLcp > 0 && (result.labMetrics.lcpMs ?? 0) > maxLcp) {
            process.exitCode = 1;
          }
        } finally {
          await browserPool.close();
        }
      }
    );

  program
    .command("crawl <startUrl>")
    .description(
      "Crawl sitemap.xml with concurrency limit to detect site-wide SEO issues"
    )
    .option("-s, --sitemap <url>", "Explicit sitemap.xml URL")
    .option("-m, --max-pages <n>", "Maximum pages to crawl", "50")
    .option("-c, --concurrency <n>", "Concurrent requests limit", "5")
    .option("--delay <ms>", "Delay per worker in ms", "100")
    .option(
      "--render-js",
      "Render each page via headless Chromium for CSR/SPA sites",
      false
    )
    .option(
      "--fail-on-issues",
      "Exit with code 1 on broken pages, redirect chains, or hreflang errors",
      false
    )
    .action(
      async (
        startUrl: string,
        opts: {
          sitemap?: string;
          maxPages: string;
          concurrency: string;
          delay: string;
          renderJs: boolean;
          failOnIssues: boolean;
        }
      ) => {
        try {
          const result = await withCliProgress(
            `Crawling ${startUrl}`,
            (progress) =>
              runSeoCrawlAudit(
                {
                  startUrl,
                  sitemapUrl: opts.sitemap,
                  maxPages: Number(opts.maxPages),
                  concurrency: Number(opts.concurrency),
                  delayMs: Number(opts.delay),
                  followInternalLinks: true,
                  renderJs: opts.renderJs,
                  maxGroupsPerIssue: 15,
                  maxUrlsPerGroup: 5,
                  saveReport: true,
                },
                { onProgress: (msg) => progress.update(msg) }
              ),
            { quiet: isQuiet() }
          );

          process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);

          const hasCriticalCrossPageError =
            result.summary.brokenPagesCount > 0 ||
            result.summary.redirectIssuesCount > 0 ||
            result.summary.hreflangIssuesCount > 0;

          if (opts.failOnIssues && hasCriticalCrossPageError) {
            process.exitCode = 1;
          }
        } finally {
          if (opts.renderJs) {
            await browserPool.close();
          }
        }
      }
    );

  program
    .command("export <auditId>")
    .description("Export a cached auditId to sarif, markdown, action-plan, or html")
    .requiredOption("-f, --format <format>", "sarif | markdown | action-plan | html")
    .option("--min-severity <level>", "critical | warning | info", "warning")
    .option(
      "--source-file <path>",
      "Repo-relative file path for SARIF annotations"
    )
    .option(
      "--gsc-report <path>",
      "Path to saved GSC audit JSON to embed in action-plan"
    )
    .option(
      "--rank-report <path>",
      "Path to saved seo_rank_report JSON to embed in action-plan"
    )
    .option("-o, --output <path>", "Output file path")
    .option("--stdout", "Print exported content directly to stdout", false)
    .action(
      async (
        auditId: string,
        opts: {
          format: "sarif" | "markdown" | "action-plan" | "html";
          minSeverity: "critical" | "warning" | "info";
          sourceFile?: string;
          gscReport?: string;
          rankReport?: string;
          output?: string;
          stdout: boolean;
        }
      ) => {
        const result = await withCliProgress(
          `Exporting ${auditId} as ${opts.format}`,
          () =>
            exportSeoReport({
              auditId,
              format: opts.format,
              minSeverity: opts.minSeverity,
              sourceFile: opts.sourceFile,
              gscReportPath: opts.gscReport,
              rankReportPath: opts.rankReport,
              outputPath: opts.output,
              includeContent: Boolean(opts.stdout),
            }),
          { quiet: isQuiet() }
        );

        if (opts.stdout && result.content) {
          process.stdout.write(`${result.content}\n`);
        } else {
          process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        }
      }
    );

  program.command("report")
    .description("Generate or export a versioned report from local JSON")
    .command("export <input>")
    .description("Export a ReportDocument or a source request")
    .requiredOption("-f, --format <format>", REPORT_FORMATS.join(" | "))
    .requiredOption("-o, --output <path>", "Create the report at this path")
    .action(async (input: string, options: { format: string; output: string }) => {
      const format = REPORT_FORMATS.find(format => format === options.format);
      if (!format) throw new Error(`Unsupported report format: ${options.format}`);
      const report = parseReportInput(JSON.parse(await fs.readFile(input, "utf8")));
      try {
        const content = await exportUnifiedReport(report, format);
        await fs.writeFile(options.output, content, { flag: "wx" });
        process.stdout.write(JSON.stringify({ id: report.id, format, outputPath: options.output }) + "\n");
      } finally {
        if (format === "pdf") await browserPool.close();
      }
    });

  // P1: Git Branch Baseline subcommands
  const baselineCmd = program
    .command("baseline")
    .description("Manage compact Git branch SEO baselines (.seo-check/baselines/)");

  baselineCmd
    .command("save <auditId>")
    .description("Save an audit snapshot as a Git branch baseline")
    .option("-b, --branch <name>", "Branch name (auto-detected if omitted)")
    .option("--dir <path>", "Custom baseline directory")
    .action(async (auditId: string, opts: { branch?: string; dir?: string }) => {
      const res = await withCliProgress(
        `Saving baseline for ${auditId}`,
        () =>
          saveSeoBaseline({
            auditId,
            branch: opts.branch,
            baselineDir: opts.dir,
          }),
        { quiet: isQuiet() }
      );
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    });

  baselineCmd
    .command("diff <targetAuditId>")
    .description("Diff a target auditId against a saved branch baseline")
    .option("-b, --branch <name>", "Baseline branch name", "main")
    .option("--dir <path>", "Custom baseline directory")
    .option("--fail-on-regression", "Exit with code 1 on regression", false)
    .action(
      async (
        targetAuditId: string,
        opts: { branch: string; dir?: string; failOnRegression: boolean }
      ) => {
        const res = await withCliProgress(
          `Diffing ${targetAuditId} against baseline (${opts.branch})`,
          () =>
            diffAgainstSeoBaseline({
              targetAuditId,
              branch: opts.branch,
              baselineDir: opts.dir,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
        if (opts.failOnRegression && res.summary.regressedCount > 0) {
          process.exitCode = 1;
        }
      }
    );

  baselineCmd
    .command("list")
    .description("List saved Git branch baselines")
    .option("--dir <path>", "Custom baseline directory")
    .action(async (opts: { dir?: string }) => {
      const list = await withCliProgress(
        "Listing saved baselines",
        () => listSeoBaselines(opts.dir),
        { quiet: isQuiet() }
      );
      process.stdout.write(`${JSON.stringify(list, null, 2)}\n`);
    });

  // P2: WordPress REST API fallback subcommands
  const wpCmd = program
    .command("wp")
    .description("WordPress REST API SEO fallback (for WP < 6.9 or sites without mcp-adapter)");

  wpCmd
    .command("resolve <url>")
    .description("Resolve a live WordPress page or media URL to its post/attachment ID")
    .option("--site <url>", "WordPress site URL (defaults to WP_SITE_URL)")
    .action(async (url: string, opts: { site?: string }) => {
      const res = await withCliProgress(
        `Resolving WordPress URL ${url}`,
        () =>
          runWordPressRestAction({
            action: "resolve-url",
            siteUrl: opts.site,
            url,
          }),
        { quiet: isQuiet() }
      );
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    });

  wpCmd
    .command("inspect-blocks <postId>")
    .description("Inspect Gutenberg blocks & Elementor JSON for missing alt / heading issues")
    .option("--site <url>", "WordPress site URL (defaults to WP_SITE_URL)")
    .option("--type <type>", "posts | pages", "posts")
    .action(async (postId: string, opts: { site?: string; type: "posts" | "pages" }) => {
      const res = await withCliProgress(
        `Inspecting WordPress blocks for #${postId}`,
        () =>
          runWordPressRestAction({
            action: "inspect-blocks",
            siteUrl: opts.site,
            postId: Number(postId),
            postType: opts.type,
          }),
        { quiet: isQuiet() }
      );
      process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    });

  // P2.5: Google Search Console (GSC) API subcommands
  const gscCmd = program
    .command("gsc")
    .description("Google Search Console API audit & remediation commands");

  gscCmd
    .command("login")
    .description("Authenticate with Google Search Console OAuth 2.0 (starts a local callback server or exchanges --code)")
    .option("--client-id <id>", "Google OAuth Client ID (defaults to GSC_CLIENT_ID)")
    .option("--client-secret <secret>", "Google OAuth Client Secret (defaults to GSC_CLIENT_SECRET)")
    .option("--code <code>", "Authorization code to exchange for refresh token")
    .option("--redirect-uri <uri>", "OAuth redirect URI", "http://localhost:8787/oauth/google/callback")
    .option("--no-open", "Do not automatically open the consent URL in a browser")
    .option("--manual", "Print the consent URL and exit without starting a local callback server")
    .option("--no-save-env", "Do not automatically write GSC_REFRESH_TOKEN to .env")
    .action(
      async (opts: {
        clientId?: string;
        clientSecret?: string;
        code?: string;
        redirectUri: string;
        open?: boolean;
        manual?: boolean;
        saveEnv?: boolean;
      }) => {
        const clientId = opts.clientId || process.env.GSC_CLIENT_ID?.trim();
        if (!clientId) {
          throw new Error("Provide --client-id or set GSC_CLIENT_ID.");
        }
        const clientSecret =
          opts.clientSecret || process.env.GSC_CLIENT_SECRET?.trim();

        let code = opts.code?.trim();
        if (!code) {
          if (opts.manual || !isLocalHttpRedirectUri(opts.redirectUri)) {
            const url = buildGscOAuthAuthorizeUrl(clientId, opts.redirectUri);
            printManualGscLoginInstructions(url);
            return;
          }

          const state = crypto.randomBytes(16).toString("hex");
          const url = buildGscOAuthAuthorizeUrl(clientId, opts.redirectUri, state);

          try {
            const result = await waitForGscOAuthCallback({
              redirectUri: opts.redirectUri,
              expectedState: state,
              onListening: (listeningUri) => {
                process.stderr.write(
                  `Waiting for Google OAuth callback on ${listeningUri}...\nOpen this URL in your browser if it does not open automatically:\n\n${url}\n\n`
                );
                if (opts.open !== false) {
                  openBrowserBestEffort(url);
                }
              },
            });
            code = result.code;
          } catch (err) {
            const errCode = (err as NodeJS.ErrnoException)?.code;
            if (errCode === "EADDRINUSE" || errCode === "EACCES") {
              process.stderr.write(
                `Could not bind local callback server (${errCode}). Falling back to manual mode:\n\n`
              );
              printManualGscLoginInstructions(
                buildGscOAuthAuthorizeUrl(clientId, opts.redirectUri)
              );
              return;
            }
            throw err;
          }
        }

        if (!clientSecret) {
          process.stdout.write(
            `Authorization code received: ${code}\n\nSet GSC_CLIENT_SECRET or re-run with --client-secret to exchange for a refresh token:\n  seo-web gsc login --code "${code}" --client-secret "<SECRET>"\n`
          );
          return;
        }
        const tokens = await withCliProgress(
          "Exchanging Google OAuth authorization code",
          () =>
            exchangeGscOAuthCode({
              clientId,
              clientSecret,
              code,
              redirectUri: opts.redirectUri,
            }),
          { quiet: isQuiet() }
        );
        let savedEnvPath: string | null = null;
        if (opts.saveEnv !== false && tokens.refreshToken) {
          const { envFile } = program.opts<{ envFile?: string }>();
          const targetEnv = resolveTargetEnvFile(envFile);
          savedEnvPath = upsertEnvFile(targetEnv, {
            GSC_CLIENT_ID: clientId,
            GSC_CLIENT_SECRET: clientSecret,
            GSC_REFRESH_TOKEN: tokens.refreshToken,
            GSC_ACCESS_TOKEN: null,
          });
          if (!isQuiet()) {
            process.stderr.write(
              `[seo-web] ✔ Updated GSC_REFRESH_TOKEN in ${savedEnvPath}\n`
            );
          }
        }
        process.stdout.write(
          `${JSON.stringify({ ...tokens, ...(savedEnvPath ? { savedEnvPath } : {}) }, null, 2)}\n`
        );
      }
    );

  gscCmd
    .command("inspect <urls...>")
    .description("Batch inspect URLs via GSC URL Inspection API (quota-guarded + cached)")
    .option("--site <siteUrl>", "GSC property URL (defaults to GSC_SITE_URL)")
    .option("-c, --concurrency <n>", "Concurrent API requests", "4")
    .option("--no-cache", "Bypass daily GSC disk cache")
    .action(
      async (
        urls: string[],
        opts: { site?: string; concurrency: string; cache: boolean }
      ) => {
        const res = await withCliProgress(
          `Inspecting ${urls.length} URL(s) via GSC API`,
          () =>
            runGscInspectUrls({
              siteUrl: opts.site,
              urls,
              concurrency: Number(opts.concurrency),
              bypassCache: opts.cache === false,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      }
    );

  gscCmd
    .command("audit")
    .description("Audit GSC 'Pages aren't indexed', 'Items are invalid', traffic drops & cannibalization")
    .option("--site <siteUrl>", "GSC property URL (defaults to GSC_SITE_URL)")
    .option("--source <mode>", "auto | csv | analytics | sitemap", "auto")
    .option("--gsc-csv <path>", "Path to Table.csv exported from GSC Web UI")
    .option("--max-urls <n>", "Max URLs to inspect", "30")
    .option("-c, --concurrency <n>", "Concurrent API requests", "4")
    .option("--no-cache", "Bypass daily GSC disk cache")
    .action(
      async (opts: {
        site?: string;
        source: "auto" | "csv" | "analytics" | "sitemap";
        gscCsv?: string;
        maxUrls: string;
        concurrency: string;
        cache: boolean;
      }) => {
        const res = await withCliProgress(
          `Auditing Google Search Console (${opts.source})`,
          () =>
            runGscAuditIssues({
              siteUrl: opts.site,
              source: opts.source,
              gscCsvPath: opts.gscCsv,
              maxInspectUrls: Number(opts.maxUrls),
              concurrency: Number(opts.concurrency),
              bypassCache: opts.cache === false,
              saveReport: true,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      }
    );

  gscCmd
    .command("sitemaps")
    .description("List, inspect, or submit sitemaps via GSC Sitemaps API")
    .option("--site <siteUrl>", "GSC property URL (defaults to GSC_SITE_URL)")
    .option("--action <action>", "list | get | submit", "list")
    .option("--feedpath <url>", "Sitemap URL (for get or submit)")
    .action(
      async (opts: {
        site?: string;
        action: "list" | "get" | "submit";
        feedpath?: string;
      }) => {
        const res = await withCliProgress(
          `Running GSC sitemaps (${opts.action})`,
          () =>
            runGscSitemaps({
              siteUrl: opts.site,
              action: opts.action,
              feedpath: opts.feedpath,
            }),
          { quiet: isQuiet() }
        );
        process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      }
    );

  program
    .command("setup <target>")
    .description(
      "Configure seo-web-mcp plugin and skills (seo-audit, seo-optimize, seo-wp-optimize, seo-gsc-fix) for codex or antigravity"
    )
    .option("-s, --scope <scope>", "user | project", "user")
    .option(
      "--pm <manager>",
      "Package manager runner for codex MCP config: npm | pnpm (auto-detected if omitted)"
    )
    .option("--slim", "Register MCP server in --slim mode (codex)", false)
    .option(
      "--clean",
      "Remove duplicate SEO skills in .agents/skills when installing Antigravity plugin",
      false
    )
    .option("--dry-run", "Preview changes without writing files", false)
    .action(
      async (
        target: string,
        opts: {
          scope: string;
          pm?: string;
          slim: boolean;
          clean: boolean;
          dryRun: boolean;
        }
      ) => {
        if (target !== "codex" && target !== "antigravity") {
          throw new Error(
            `Unsupported target "${target}". Use "codex" or "antigravity".`
          );
        }
        if (opts.pm && opts.pm !== "npm" && opts.pm !== "pnpm") {
          throw new Error(
            `Unsupported package manager "${opts.pm}". Use "npm" or "pnpm".`
          );
        }
        const actions = await withCliProgress(
          `Configuring ${target} (${opts.scope === "project" ? "project" : "user"})`,
          () =>
            runSetupCommand({
              target: target as SetupTarget,
              scope: opts.scope === "project" ? "project" : "user",
              packageManager: opts.pm as PackageManagerChoice | undefined,
              slim: Boolean(opts.slim),
              clean: Boolean(opts.clean),
              dryRun: Boolean(opts.dryRun),
            }),
          { quiet: isQuiet() }
        );
        for (const line of actions) {
          process.stdout.write(`- ${line}\n`);
        }
      }
    );

  program
    .command("doctor")
    .description(
      "Check runtime readiness (Node.js, Chromium, cache dir, optional CrUX & GSC API credentials)"
    )
    .action(async () => {
      const result = await withCliProgress(
        "Checking seo-web runtime readiness",
        (spinner) => runSeoDoctor((msg) => spinner.update(msg)),
        { quiet: isQuiet() }
      );
      printCliOutput(result, renderDoctorUi, { json: isJson() });
      if (!result.ready) {
        process.exitCode = 1;
      }
    });

  // Keyword Rank Tracking subcommands
  const rankCmd = program
    .command("rank")
    .description("Keyword Rank Tracking (GSC + Live SERP APIs: Serper, SerpApi, DataForSEO)");

  rankCmd
    .command("check <domain>")
    .description("Check keyword rankings for a domain and append JSONL snapshot")
    .option("-k, --keywords <list>", "Comma-separated keywords")
    .option("-f, --file <path>", "Path to newline-separated keywords file")
    .option("--country <gl>", "Google country code", "vn")
    .option("--lang <hl>", "Google language code", "vi")
    .option("--location <loc>", "Geo location string")
    .option("-d, --device <device>", "mobile | desktop", "mobile")
    .option("--provider <provider>", "auto | gsc | serper | serpapi | dataforseo", "auto")
    .option("--competitors <list>", "Comma-separated competitor domains")
    .option("--max-keywords <n>", "Safety cap on keywords per run", "25")
    .option("--depth <n>", "SERP depth (10-100)", "20")
    .option("--dry-run", "Estimate API credits without calling Live SERP", false)
    .action(
      async (
        domain: string,
        opts: {
          keywords?: string;
          file?: string;
          country: string;
          lang: string;
          location?: string;
          device: RankDevice;
          provider: RankProvider;
          competitors?: string;
          maxKeywords: string;
          depth: string;
          dryRun: boolean;
        }
      ) => {
        const kwList: string[] = [];
        if (opts.keywords) {
          kwList.push(...opts.keywords.split(",").map((s) => s.trim()).filter(Boolean));
        }
        if (opts.file) {
          const raw = await fs.readFile(opts.file, "utf-8");
          kwList.push(...raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
        }
        const competitors = opts.competitors
          ? opts.competitors.split(",").map((s) => s.trim()).filter(Boolean)
          : [];

        const result = await withCliProgress(
          `Checking keyword ranks for ${domain}`,
          (spinner) =>
            runRankCheck(
              {
                domain,
                keywords: kwList.length > 0 ? kwList : undefined,
                country: opts.country,
                lang: opts.lang,
                location: opts.location,
                device: opts.device,
                provider: opts.provider,
                competitors,
                maxKeywords: Number(opts.maxKeywords),
                depth: Number(opts.depth),
                dryRun: Boolean(opts.dryRun),
              },
              (msg) => spinner.update(msg)
            ),
          { quiet: isQuiet() }
        );
        printCliOutput(result, renderRankCheckUi, { json: isJson() });
      }
    );

  rankCmd
    .command("history <domain>")
    .description("Summarize rank history & opportunities for a domain")
    .option("--days <n>", "Lookback window in days", "28")
    .option("--competitors <list>", "Comma-separated competitor domains")
    .action(async (domain: string, opts: { days: string; competitors?: string }) => {
      const competitors = opts.competitors
        ? opts.competitors.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const result = await withCliProgress(
        `Loading rank history for ${domain} (${opts.days}d)`,
        () =>
          buildRankReport({
            domain,
            days: Number(opts.days),
            competitors,
          }),
        { quiet: isQuiet() }
      );
      printCliOutput(result, renderRankReportUi, { json: isJson() });
    });

  rankCmd
    .command("diff <domain>")
    .description("Show rank report & delta trends over N days")
    .option("--days <n>", "Lookback window in days", "7")
    .option("--competitors <list>", "Comma-separated competitor domains")
    .action(async (domain: string, opts: { days: string; competitors?: string }) => {
      const competitors = opts.competitors
        ? opts.competitors.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const result = await withCliProgress(
        `Comparing rank trends for ${domain} (${opts.days}d)`,
        () =>
          buildRankReport({
            domain,
            days: Number(opts.days),
            competitors,
          }),
        { quiet: isQuiet() }
      );
      printCliOutput(result, renderRankReportUi, { json: isJson() });
    });

  // SEO Content Brief & Scoring subcommands
  const contentCmd = program
    .command("content")
    .description("SEO article research brief & quality scoring");

  contentCmd
    .command("brief <keyword>")
    .description("Generate an SEO content brief from SERP competitors & GSC")
    .option("--url <url>", "Target site URL for hreflang detection, internal links & GSC context")
    .option("--country <gl>", "Google country code", "vn")
    .option("--lang <hl>", "Google language code", "vi")
    .option("--languages <list>", "Comma-separated lang:country pairs for multilingual sites (e.g., vi:vn,en:us)")
    .option("--type <articleType>", "guide | news | case-study | comparison | product-launch", "guide")
    .option("--angle <angle>", "Intentional editorial angle or goal")
    .option("--category <category>", "Target WordPress category slug/name (e.g., tin-tuc, news)")
    .option("--require-sources", "Require verifiable primary sources/citations in brief", false)
    .option("--competitors <urls>", "Comma-separated competitor URLs")
    .action(
      async (
        keyword: string,
        opts: {
          url?: string;
          country: string;
          lang: string;
          languages?: string;
          type: "guide" | "news" | "case-study" | "comparison" | "product-launch";
          angle?: string;
          category?: string;
          requireSources: boolean;
          competitors?: string;
        }
      ) => {
        const competitorUrls = opts.competitors
          ? opts.competitors.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined;
        const languages = opts.languages
          ? opts.languages
              .split(",")
              .map((pair) => {
                const [l, c] = pair.trim().split(":");
                return { lang: l || opts.lang, country: c || opts.country };
              })
              .filter((x) => Boolean(x.lang))
          : undefined;
        const result = await withCliProgress(
          `Building SEO content brief for "${keyword}"`,
          (spinner) =>
            buildContentBrief(
              {
                keyword,
                url: opts.url,
                country: opts.country,
                lang: opts.lang,
                articleType: opts.type,
                angle: opts.angle,
                category: opts.category,
                requireSources: Boolean(opts.requireSources),
                languages,
                competitorUrls,
              },
              (msg) => spinner.update(msg)
            ).finally(() => browserPool.close()),
          { quiet: isQuiet() }
        );
        printCliOutput(result, renderContentBriefUi, { json: isJson() });
      }
    );

  contentCmd
    .command("trends <topic>")
    .description("Discover trending news & GSC rising topics for an editorial category")
    .option("--url <url>", "Optional target site URL for GSC rising queries")
    .option("--country <gl>", "Google country code", "vn")
    .option("--lang <hl>", "Google language code", "vi")
    .option("--category <cat>", "Editorial category context", "news")
    .option("--max <n>", "Maximum trending topics", "10")
    .action(
      async (
        topic: string,
        opts: { url?: string; country: string; lang: string; category: string; max: string }
      ) => {
        const result = await withCliProgress(
          `Discovering trends for "${topic}" (${opts.country}/${opts.lang})`,
          () =>
            discoverContentTrends({
              topic,
              url: opts.url,
              country: opts.country,
              lang: opts.lang,
              category: opts.category,
              maxTopics: Number(opts.max),
            }),
          { quiet: isQuiet() }
        );
        printCliOutput(result, renderContentTrendsUi, { json: isJson() });
      }
    );

  contentCmd
    .command("score <file>")
    .description("Score a Markdown/HTML article draft against SEO & E-E-A-T rules")
    .requiredOption("-k, --keyword <keyword>", "Primary target keyword")
    .requiredOption("-t, --title <title>", "Article SEO title")
    .option("-m, --meta <description>", "Meta description", "")
    .option("--lang <lang>", "Article language code (vi, en, ja...)", "vi")
    .option("--target-words <n>", "Target word count", "1200")
    .option("--require-sources", "Enforce >= 1 verifiable external source link as critical", false)
    .action(
      async (
        file: string,
        opts: { keyword: string; title: string; meta: string; lang: string; targetWords: string; requireSources: boolean }
      ) => {
        const result = await withCliProgress(
          `Scoring SEO content (${file})`,
          async () => {
            const content = await fs.readFile(file, "utf-8");
            return scoreArticleContent({
              keyword: opts.keyword,
              lang: opts.lang,
              title: opts.title,
              metaDescription: opts.meta,
              content,
              targetWordCount: Number(opts.targetWords),
              requireSources: Boolean(opts.requireSources),
            });
          },
          { quiet: isQuiet() }
        );
        printCliOutput(result, renderContentScoreUi, { json: isJson() });
      }
    );

  return program;
}
