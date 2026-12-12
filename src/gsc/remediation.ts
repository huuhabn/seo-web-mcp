import { DEPRECATED_OR_RESTRICTED_SCHEMAS } from "../plugins/seo-pro/onpage-rich.js";

export interface GscRemediationPlaybook {
  category: "not-indexed" | "invalid-item";
  priority: "P0" | "P1" | "P2";
  diagnosisTools: string[];
  rootCauseSummary: string;
  fixSteps: string[];
  deprecatedSchemaWarning?: string;
}

export function mapCoverageStateToRemediation(
  coverageState: string
): GscRemediationPlaybook {
  const s = coverageState.toLowerCase();

  if (s.includes("noindex")) {
    return {
      category: "not-indexed",
      priority: "P0",
      diagnosisTools: [
        'seo_lighthouse_audit(url, categories: ["seo", "ssr-parity"])',
      ],
      rootCauseSummary:
        'Page emits <meta name="robots" content="noindex"> or HTTP X-Robots-Tag: noindex.',
      fixSteps: [
        "Verify whether the URL should be indexable.",
        "Remove noindex from layout/head template (Next.js metadata.robots / Laravel Blade) or Yoast/Rank Math post meta via WordPress MCP.",
        "Purge cache, re-run seo_lighthouse_audit(noCache: true), then click Validate Fix in GSC UI.",
      ],
    };
  }

  if (s.includes("404") || s.includes("not found")) {
    return {
      category: "not-indexed",
      priority: "P0",
      diagnosisTools: [
        "seo_crawl_audit(startUrl) -> brokenPages & linkedFromSample",
        'seo_lighthouse_audit(url, categories: ["onpage-rich"]) -> content-eeat-citability',
      ],
      rootCauseSummary: s.includes("soft")
        ? "URL returns HTTP 200 but displays empty/thin/not-found content (Soft 404)."
        : "URL returns HTTP 404/410 while still linked internally or listed in sitemap.xml.",
      fixSteps: [
        "Update internal links in linkedFromSample to point to the canonical 200 destination.",
        "Remove dead URLs from sitemap.xml (or enrich thin content for Soft 404).",
        "If the page moved permanently, configure a single-hop 301 redirect (Approval Gate on WordPress).",
      ],
    };
  }

  if (s.includes("redirect")) {
    return {
      category: "not-indexed",
      priority: "P1",
      diagnosisTools: ["seo_crawl_audit(startUrl) -> redirectIssues"],
      rootCauseSummary:
        "Redirecting URL (or redirect chain/error) is still submitted in sitemap.xml or linked internally.",
      fixSteps: [
        "Replace redirecting URLs in sitemap.xml with their final HTTP 200 canonical URLs.",
        "Collapse multi-hop redirect chains (http -> https -> www -> trailing slash) into one 301 hop.",
      ],
    };
  }

  if (s.includes("canonical") || s.includes("duplicate")) {
    return {
      category: "not-indexed",
      priority: "P1",
      diagnosisTools: [
        'seo_lighthouse_audit(url, categories: ["seo", "ssr-parity"]) -> ssr-meta-parity',
        "seo_crawl_audit(startUrl) -> duplicates",
      ],
      rootCauseSummary:
        "Google selected a different canonical URL than declared (or duplicate content lacks a consistent self-referencing canonical).",
      fixSteps: [
        "Compare googleCanonical vs userCanonical in GSC inspection output.",
        "Ensure SSR HTML emits an absolute canonical URL matching HTTPS, host (www/non-www), and trailing-slash conventions (check Next.js metadataBase or Laravel APP_URL).",
        "Differentiate duplicate Title/H1/Meta Description across pagination or variant pages.",
      ],
    };
  }

  if (s.includes("robots.txt")) {
    return {
      category: "not-indexed",
      priority: "P0",
      diagnosisTools: [
        'seo_lighthouse_audit(url, categories: ["seo", "ai-geo"]) -> ai-crawler-robots',
      ],
      rootCauseSummary: "A Disallow rule in robots.txt is blocking Googlebot from crawling this path.",
      fixSteps: [
        "Inspect /robots.txt and remove or narrow the Disallow directive blocking Googlebot.",
        "Keep AI Training bot rules separated so Googlebot and AI Search bots remain unaffected.",
      ],
    };
  }

  if (s.includes("crawled - currently not indexed") || s.includes("discovered - currently not indexed")) {
    return {
      category: "not-indexed",
      priority: "P1",
      diagnosisTools: [
        'seo_lighthouse_audit(url, categories: ["ssr-parity", "onpage-rich"]) -> ssr-content-parity, content-eeat-citability',
        "seo_crawl_audit(startUrl) -> orphanPages, duplicates",
      ],
      rootCauseSummary:
        "Google crawled/discovered the URL but chose not to index it (common causes: CSR-only rendering, thin/duplicate content, weak internal linking/orphan page).",
      fixSteps: [
        "Ensure H1, primary copy, and internal links render in initial SSR HTML (ssr-content-parity).",
        "Expand substantive content & E-E-A-T signals (author, date, unique value) and remove near-duplicate pages.",
        "Add contextual internal links from high-authority hubs if the page is an orphan.",
      ],
    };
  }

  if (s.includes("5xx") || s.includes("server error")) {
    return {
      category: "not-indexed",
      priority: "P0",
      diagnosisTools: ["seo_lighthouse_audit(url) -> meta.httpStatus"],
      rootCauseSummary: "Origin server returned 5xx errors or timed out during Googlebot crawl.",
      fixSteps: [
        "Inspect server/PHP/Node logs and CDN origin timeouts (do not patch page copy for infrastructure 5xx).",
        "Verify stable HTTP 200 responses before clicking Validate Fix in GSC UI.",
      ],
    };
  }

  return {
    category: "not-indexed",
    priority: "P2",
    diagnosisTools: ['seo_lighthouse_audit(url, categories: ["seo", "ssr-parity", "onpage-rich"])'],
    rootCauseSummary: `GSC reported non-indexed coverage state: "${coverageState}".`,
    fixSteps: [
      "Run seo_lighthouse_audit on a representative sample URL to verify HTTP status, canonical, robots, and SSR content parity.",
    ],
  };
}

export function mapRichResultIssueToRemediation(
  richResultType: string,
  severity: "ERROR" | "WARNING" | "SEVERITY_UNSPECIFIED",
  issueMessage: string
): GscRemediationPlaybook {
  // Check if the rich result type corresponds to a deprecated/restricted schema
  let deprecatedWarning: string | undefined;
  for (const [schemaName, meta] of Object.entries(DEPRECATED_OR_RESTRICTED_SCHEMAS)) {
    if (richResultType.toLowerCase().includes(schemaName.toLowerCase())) {
      deprecatedWarning = `${schemaName} (${meta.status}): ${meta.guidance}`;
      break;
    }
  }

  return {
    category: "invalid-item",
    priority: severity === "ERROR" ? "P0" : "P2",
    diagnosisTools: [
      'seo_lighthouse_audit(url, categories: ["onpage-rich"])',
      'seo_inspect_issue(auditId, "schema-rich-results")',
    ],
    rootCauseSummary: `GSC Rich Result ${severity} on "${richResultType}": ${issueMessage}`,
    fixSteps: [
      'Run seo_lighthouse_audit(categories: ["onpage-rich"]) and seo_inspect_issue(auditId, "schema-rich-results") on a sample URL to pinpoint exact scriptSelector and jsonPath.',
      "Patch the JSON-LD generator template (Next.js/Laravel) or WooCommerce/Yoast/Rank Math schema configuration.",
      "Verify with seo_compare_audits(noCache: true), then click Validate Fix in GSC Web UI.",
    ],
    ...(deprecatedWarning ? { deprecatedSchemaWarning: deprecatedWarning } : {}),
  };
}
