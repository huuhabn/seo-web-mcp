import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  diffAgainstSeoBaseline,
  listSeoBaselines,
  saveSeoBaseline,
} from "../baseline/manager.js";
import { browserPool } from "../browser/browser-pool.js";
import { runSeoDoctor } from "../cli/doctor.js";
import { buildContentBrief } from "../content/brief-builder.js";
import { scoreArticleContent } from "../content/scorer.js";
import { discoverContentTrends } from "../content/trends-researcher.js";
import { runSeoCrawlAudit } from "../crawl/analyzer.js";
import { runSeoCwvTrace } from "../cwv/trace-runner.js";
import { exportSeoReport } from "../export/exporter.js";
import {
  runGscAuditIssues,
  runGscInspectUrls,
  runGscSitemaps,
} from "../gsc/client.js";
import { runSeoLighthouseAudit } from "../lighthouse/runner.js";
import { compareSeoAudits } from "../normalizer/comparator.js";
import { inspectSeoIssue } from "../normalizer/inspector.js";
import { buildRankReport, runRankCheck } from "../rank/analyzer.js";
import { parseReportInput } from "../reports/adapters.js";
import { exportUnifiedReport, REPORT_FORMATS } from "../reports/export.js";
import {
  InspectIssueInputSchema,
  SeoAuditInputSchema,
  SeoAuditOutputSchema,
} from "../schemas/audit.schema.js";
import { BaselineToolInputSchema } from "../schemas/baseline.schema.js";
import {
  CrawlAuditInputSchema,
  CrawlAuditOutputSchema,
} from "../schemas/crawl.schema.js";
import { DoctorOutputSchema } from "../schemas/doctor.schema.js";
import {
  ExportReportInputSchema,
  ExportReportOutputSchema,
} from "../schemas/export.schema.js";
import {
  CompareAuditsInputSchema,
  CompareAuditsOutputSchema,
  CwvTraceInputSchema,
  CwvTraceOutputSchema,
} from "../schemas/extended.schema.js";
import {
  GscAuditIssuesInputSchema,
  GscInspectUrlsInputSchema,
  GscInspectUrlsOutputSchema,
  GscSitemapsInputSchema,
} from "../schemas/gsc.schema.js";
import {
  ContentBriefInputSchema,
  ContentBriefOutputSchema,
  ContentScoreInputSchema,
  ContentScoreOutputSchema,
  ContentTrendsInputSchema,
  ContentTrendsOutputSchema,
} from "../schemas/content.schema.js";
import {
  RankCheckInputSchema,
  RankCheckOutputSchema,
  RankReportInputSchema,
  RankReportOutputSchema,
} from "../schemas/rank.schema.js";
import { WpRestToolInputSchema } from "../schemas/wordpress.schema.js";
import { loadEnv } from "../utils/env.js";
import { PACKAGE_VERSION } from "../utils/version.js";
import { runWordPressRestAction } from "../wordpress/client.js";

export interface McpServerOptions {
  slim?: boolean;
}

export async function startMcpServer(options: McpServerOptions = {}) {
  loadEnv();
  const server = new McpServer({
    name: "seo-web-mcp",
    version: PACKAGE_VERSION,
  });

  if (!options.slim) {
    server.registerTool("seo_unified_report_export", {
      title: "Export unified SEO report",
      description: "Builds a report from supplied JSON and returns its content. PDF content uses base64 encoding.",
      inputSchema: { report: z.record(z.unknown()), format: z.enum(REPORT_FORMATS) },
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, async ({ report, format }) => {
      try {
        const document = parseReportInput(report);
        const result = await exportUnifiedReport(document, format);
        const output = typeof result === "string"
          ? { id: document.id, format, encoding: "utf8", content: result }
          : { id: document.id, format, encoding: "base64", content: Buffer.from(result).toString("base64") };
        return { structuredContent: output, content: [{ type: "text", text: JSON.stringify(output) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    });
  }

  server.registerTool(
    "seo_lighthouse_audit",
    {
      title: "SEO Lighthouse + SEO Pro Audit",
      description:
        "Run Lighthouse 13 + SEO Pro (SSR/CSR parity, 2026 Schema Rich Results, media optimization, E-E-A-T, security headers, 3-tier AI/GEO) in an isolated browser context. Returns compact scores, prioritized issues, and an auditId.",
      inputSchema: SeoAuditInputSchema.shape,
      outputSchema: SeoAuditOutputSchema.shape,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      try {
        const result = await runSeoLighthouseAudit(args);
        return {
          structuredContent: result,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          isError: true,
          content: [{ type: "text", text: `SEO audit failed: ${message}` }],
        };
      }
    }
  );

  server.registerTool(
    "seo_inspect_issue",
    {
      title: "Inspect SEO Issue Evidence",
      description:
        "Drill down into a specific failed issueId from a cached auditId (supports dom pattern grouping, ssr-diff, and schema jsonPath violations).",
      inputSchema: InspectIssueInputSchema.shape,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await inspectSeoIssue(args);
        return {
          structuredContent: result as Record<string, unknown>,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          isError: true,
          content: [{ type: "text", text: `Inspect failed: ${message}` }],
        };
      }
    }
  );

  if (!options.slim) {
    server.registerTool(
      "seo_compare_audits",
      {
        title: "Compare Two SEO Audits",
        description:
          "Compute score deltas and diff failed issues (regressed, fixed, changed) between baselineAuditId and targetAuditId.",
        inputSchema: CompareAuditsInputSchema.shape,
        outputSchema: CompareAuditsOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const result = await compareSeoAudits(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [
              { type: "text", text: `Compare audits failed: ${message}` },
            ],
          };
        }
      }
    );

    server.registerTool(
      "seo_cwv_trace",
      {
        title: "Core Web Vitals CDP Trace (LCP, CLS, Lab INP & CrUX)",
        description:
          "Measure real LCP (4-phase breakdown + DOM culprit), CLS (session window + shifted nodes), optional synthetic Lab INP (3-phase breakdown), render-blocking resources, and optional CrUX p75 field data.",
        inputSchema: CwvTraceInputSchema.shape,
        outputSchema: CwvTraceOutputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runSeoCwvTrace(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `CWV trace failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_crawl_audit",
      {
        title: "Site-wide Sitemap & Cross-Page SEO Crawl",
        description:
          "Crawl sitemap.xml and internal links (static HTML or optional renderJs for SPAs) to detect duplicate Title/H1/Meta Description, orphan pages, redirect chains/loops, broken URLs, and hreflang mismatches.",
        inputSchema: CrawlAuditInputSchema.shape,
        outputSchema: CrawlAuditOutputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runSeoCrawlAudit(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [
              { type: "text", text: `Crawl audit failed: ${message}` },
            ],
          };
        }
      }
    );

    server.registerTool(
      "seo_export_report",
      {
        title: "Export SEO Audit Report (SARIF / Markdown / Action Plan / HTML)",
        description:
          "Export a cached auditId to SARIF 2.1.0, Markdown checklist, P0-P3 ACTION-PLAN.md (with optional GSC matrix), or HTML.",
        inputSchema: ExportReportInputSchema.shape,
        outputSchema: ExportReportOutputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const result = await exportSeoReport(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [
              { type: "text", text: `Export report failed: ${message}` },
            ],
          };
        }
      }
    );

    server.registerTool(
      "seo_baseline",
      {
        title: "Git Branch SEO Baseline Manager",
        description:
          "Save, list, or diff compact SEO audit baselines stored by Git branch in .seo-check/baselines/ for PR regression checks.",
        inputSchema: BaselineToolInputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const parsed = BaselineToolInputSchema.parse(args);
          let result: Record<string, unknown>;
          if (parsed.action === "list") {
            const baselines = await listSeoBaselines(parsed.baselineDir);
            result = { action: "list", count: baselines.length, baselines };
          } else if (parsed.action === "save") {
            if (!parsed.auditId) throw new Error("auditId is required for action='save'.");
            result = await saveSeoBaseline({
              auditId: parsed.auditId,
              branch: parsed.branch,
              baselineDir: parsed.baselineDir,
            });
          } else {
            if (!parsed.auditId) throw new Error("auditId is required for action='diff'.");
            result = await diffAgainstSeoBaseline({
              targetAuditId: parsed.auditId,
              branch: parsed.branch,
              baselineDir: parsed.baselineDir,
            });
          }
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Baseline action failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_wp_rest",
      {
        title: "WordPress REST API SEO Fallback & Block Inspector",
        description:
          "WordPress REST API fallback for sites without mcp-adapter (WP < 6.9): resolve-url, update-seo-meta (Yoast/Rank Math/AIOSEO/SEOPress), update-media-alt, and inspect-blocks (Gutenberg & Elementor JSON).",
        inputSchema: WpRestToolInputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runWordPressRestAction(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `WordPress REST action failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_gsc_inspect_urls",
      {
        title: "GSC URL Inspection Batch (Quota-Guarded)",
        description:
          "Inspect URLs via Google Search Console URL Inspection API with daily quota guard (2000/day) and disk cache. Returns indexVerdict, coverageState, canonicals, and richResultsIssues.",
        inputSchema: GscInspectUrlsInputSchema.shape,
        outputSchema: GscInspectUrlsOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runGscInspectUrls(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `GSC inspect failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_gsc_audit_issues",
      {
        title: "GSC Audit Issues (Pages Aren't Indexed & Invalid Items)",
        description:
          "Ingests URLs from GSC CSV exports, Search Analytics (28d traffic drops & cannibalization), and Sitemaps API, inspects them via URL Inspection API, and groups 'Pages aren't indexed' & 'Items are invalid' with remediation playbooks.",
        inputSchema: GscAuditIssuesInputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runGscAuditIssues(args);
          return {
            structuredContent: result as unknown as Record<string, unknown>,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `GSC audit failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_gsc_sitemaps",
      {
        title: "GSC Sitemaps Inspect & Submit",
        description:
          "List, inspect submitted-vs-indexed gaps, or re-submit sitemaps via Google Search Console Sitemaps API.",
        inputSchema: GscSitemapsInputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runGscSitemaps(args);
          return {
            structuredContent: result as Record<string, unknown>,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `GSC sitemaps failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_doctor",
      {
        title: "SEO Check MCP Runtime Doctor",
        description:
          "Read-only preflight check verifying Node.js version, Chromium binary, cache directory writability, CrUX API key, and GSC API credentials.",
        inputSchema: {},
        outputSchema: DoctorOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async () => {
        const result = await runSeoDoctor();
        return {
          structuredContent: result,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      }
    );

    server.registerTool(
      "seo_rank_check",
      {
        title: "Keyword Rank Check (GSC + Live SERP)",
        description:
          "Checks keyword rankings using Live SERP APIs (Serper/SerpApi/DataForSEO) or GSC Search Analytics, records JSONL history snapshots, and computes delta & SERP features.",
        inputSchema: RankCheckInputSchema.shape,
        outputSchema: RankCheckOutputSchema.shape,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await runRankCheck(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Rank check failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_rank_report",
      {
        title: "Keyword Rank Trend & Opportunity Report",
        description:
          "Aggregates rank history into Top 3, Striking Distance (4-20), Declining, AI Overview citations, GSC Cannibalization, and competitor Share of Voice.",
        inputSchema: RankReportInputSchema.shape,
        outputSchema: RankReportOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await buildRankReport(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Rank report failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_content_brief",
      {
        title: "SEO Content Brief & SERP Competitor Research",
        description:
          "Builds a structured SEO article brief from Live SERP (or Puppeteer fallback), competitor H1-H3 outlines, PAA questions, GSC queries, and sitemap internal link targets.",
        inputSchema: ContentBriefInputSchema.shape,
        outputSchema: ContentBriefOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await buildContentBrief(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Content brief failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_content_score",
      {
        title: "SEO Article Quality & E-E-A-T Scorer",
        description:
          "Scores a draft article (Markdown or HTML) against SEO on-page, heading hierarchy, keyword density, E-E-A-T/AI-GEO, and JSON-LD schema rules.",
        inputSchema: ContentScoreInputSchema.shape,
        outputSchema: ContentScoreOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const result = scoreArticleContent(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Content score failed: ${message}` }],
          };
        }
      }
    );

    server.registerTool(
      "seo_content_trends",
      {
        title: "Discover Trending & News Topics for Editorial Categories",
        description:
          "Discovers timely industry news and trending topics from Serper News, Google News RSS, and GSC rising queries for a target category (e.g., tin-tuc / news).",
        inputSchema: ContentTrendsInputSchema.shape,
        outputSchema: ContentTrendsOutputSchema.shape,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async (args) => {
        try {
          const result = await discoverContentTrends(args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            isError: true,
            content: [{ type: "text", text: `Content trends failed: ${message}` }],
          };
        }
      }
    );
  }

  const cleanup = async () => {
    await browserPool.close();
    process.exit(0);
  };
  process.once("SIGINT", cleanup);
  process.once("SIGTERM", cleanup);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
