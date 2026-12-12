import {
  DEFAULT_USER_AGENT,
  type SecurityHeadersSnapshot,
} from "../../crawl/url-utils.js";
import { imageReachabilityCache } from "../../utils/http-cache.js";
import type {
  CustomAuditEntry,
  CustomCategoryEvaluation,
  DomEvidenceItem,
  RenderedPageSnapshot,
  SchemaEvidenceItem,
  SchemaViolationItem,
  SiteType,
} from "./types.js";

const VALID_AVAILABILITY_ENUMS = new Set([
  "https://schema.org/InStock",
  "https://schema.org/OutOfStock",
  "https://schema.org/PreOrder",
  "https://schema.org/BackOrder",
  "https://schema.org/Discontinued",
  "https://schema.org/LimitedAvailability",
  "https://schema.org/OnlineOnly",
  "https://schema.org/InStoreOnly",
  "https://schema.org/SoldOut",
  "http://schema.org/InStock",
  "http://schema.org/OutOfStock",
  "http://schema.org/PreOrder",
]);

const MODERN_IMAGE_EXT_RE = /\.(webp|avif|svg)(\?|$)/i;
const MAX_LEGACY_IMAGE_BYTES = 200 * 1024; // 200KB

/**
 * Google Search Rich Results retired/restricted types (2023-2026 cleanup).
 */
export const DEPRECATED_OR_RESTRICTED_SCHEMAS: Record<
  string,
  { status: "deprecated" | "restricted"; guidance: string }
> = {
  HowTo: {
    status: "deprecated",
    guidance:
      "Google removed HowTo rich results in Sept 2023. Use clear Article/step headings instead of relying on HowTo rich snippets.",
  },
  SpecialAnnouncement: {
    status: "deprecated",
    guidance:
      "Deprecated July 31, 2025 (no active Google Search rich result replacement).",
  },
  CourseInfo: {
    status: "deprecated",
    guidance:
      "Retired from Google Search rich results in June 2025; use Course + Organization markup for general entity clarity.",
  },
  EstimatedSalary: {
    status: "deprecated",
    guidance:
      "Retired from Google Search rich results in June 2025; use baseSalary inside JobPosting if publishing jobs.",
  },
  LearningVideo: {
    status: "deprecated",
    guidance:
      "Retired in June 2025; migrate to standard VideoObject structured data.",
  },
  VehicleListing: {
    status: "deprecated",
    guidance:
      "Retired from Search rich results in June 2025; use Product / Merchant Center feeds where applicable.",
  },
  ClaimReview: {
    status: "deprecated",
    guidance:
      "Removed from Google Search rich results in June 2025 (keep only if participating in Fact Check Explorer).",
  },
  PracticeProblem: {
    status: "deprecated",
    guidance:
      "Deprecated Nov 2025 and removed from Google Search tooling in Jan 2026.",
  },
  FAQPage: {
    status: "restricted",
    guidance:
      "Restricted since Aug 2023 to authoritative government and health sites for Google SERP rich results (still helpful for AI passage extraction, do not expect SERP accordions on commercial sites).",
  },
};

function isNonEmptyString(v: unknown): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

function getTypeList(node: Record<string, unknown>): string[] {
  const raw = node["@type"];
  if (typeof raw === "string") return [raw];
  if (Array.isArray(raw)) {
    return raw.filter((x): x is string => typeof x === "string");
  }
  return [];
}

function extractImageUrlsFromField(val: unknown): string[] {
  const urls: string[] = [];
  if (typeof val === "string" && val.trim()) {
    urls.push(val.trim());
  } else if (Array.isArray(val)) {
    for (const item of val) {
      urls.push(...extractImageUrlsFromField(item));
    }
  } else if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.url === "string" && obj.url.trim()) {
      urls.push(obj.url.trim());
    }
  }
  return urls;
}

function validateSchemaNode(
  node: Record<string, unknown>,
  scriptSelector: string,
  basePath = "$"
): SchemaEvidenceItem | null {
  const types = getTypeList(node);
  if (types.length === 0) return null;

  const primaryType = types[0];
  const violations: SchemaViolationItem[] = [];

  // Check Google 2023-2026 retired/restricted rich results
  const lifecycle = DEPRECATED_OR_RESTRICTED_SCHEMAS[primaryType];
  if (lifecycle) {
    violations.push({
      jsonPath: `${basePath}["@type"]`,
      rule:
        lifecycle.status === "deprecated"
          ? "deprecated_rich_result"
          : "recommended",
      actual: primaryType,
      expected: lifecycle.guidance,
    });
  }

  if (primaryType === "Product") {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Non-empty product name string",
      });
    }
    if (!node.image) {
      violations.push({
        jsonPath: `${basePath}.image`,
        rule: "recommended",
        actual: null,
        expected: "Image URL string or array of ImageObject/URLs",
      });
    }

    const hasOffers = Boolean(node.offers);
    const hasReview = Boolean(node.review || node.aggregateRating);
    if (!hasOffers && !hasReview) {
      violations.push({
        jsonPath: `${basePath}.offers`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Offer/AggregateOffer object (or review/aggregateRating)",
      });
    }

    if (hasOffers) {
      const offerList = Array.isArray(node.offers) ? node.offers : [node.offers];
      offerList.forEach((rawOffer, idx) => {
        if (!rawOffer || typeof rawOffer !== "object") return;
        const offer = rawOffer as Record<string, unknown>;
        const prefix = Array.isArray(node.offers)
          ? `${basePath}.offers[${idx}]`
          : `${basePath}.offers`;

        if (offer.price === undefined && offer.lowPrice === undefined) {
          violations.push({
            jsonPath: `${prefix}.price`,
            rule: "required_for_rich_result",
            actual: null,
            expected: "Numeric price or price string (e.g., 450000)",
          });
        }
        if (
          !isNonEmptyString(offer.priceCurrency) ||
          !/^[A-Z]{3}$/.test(String(offer.priceCurrency))
        ) {
          violations.push({
            jsonPath: `${prefix}.priceCurrency`,
            rule: "required_for_rich_result",
            actual: offer.priceCurrency ?? null,
            expected: 'ISO 4217 currency code (e.g., "VND", "USD")',
          });
        }
        if (
          offer.availability !== undefined &&
          !VALID_AVAILABILITY_ENUMS.has(String(offer.availability))
        ) {
          violations.push({
            jsonPath: `${prefix}.availability`,
            rule: "invalid_enum",
            actual: offer.availability,
            expected: "https://schema.org/InStock (or valid ItemAvailability URI)",
          });
        }
      });
    }
  } else if (
    primaryType === "Article" ||
    primaryType === "NewsArticle" ||
    primaryType === "BlogPosting"
  ) {
    if (!isNonEmptyString(node.headline)) {
      violations.push({
        jsonPath: `${basePath}.headline`,
        rule: "required_for_rich_result",
        actual: node.headline ?? null,
        expected: "Non-empty article headline (<= 110 chars recommended)",
      });
    }
    if (!node.image) {
      violations.push({
        jsonPath: `${basePath}.image`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Article image URL or ImageObject",
      });
    }
    if (!isNonEmptyString(node.datePublished)) {
      violations.push({
        jsonPath: `${basePath}.datePublished`,
        rule: "required_for_rich_result",
        actual: node.datePublished ?? null,
        expected: "ISO 8601 date string (e.g., 2026-12-11T08:00:00Z)",
      });
    }
    if (!node.author) {
      violations.push({
        jsonPath: `${basePath}.author`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Person or Organization object with name",
      });
    }
  } else if (primaryType === "FAQPage") {
    if (!Array.isArray(node.mainEntity) || node.mainEntity.length === 0) {
      violations.push({
        jsonPath: `${basePath}.mainEntity`,
        rule: "required_for_rich_result",
        actual: node.mainEntity ?? null,
        expected: "Non-empty array of Question items",
      });
    } else {
      node.mainEntity.forEach((rawQ, idx) => {
        if (!rawQ || typeof rawQ !== "object") return;
        const q = rawQ as Record<string, unknown>;
        const ans = q.acceptedAnswer as Record<string, unknown> | undefined;
        if (!isNonEmptyString(q.name)) {
          violations.push({
            jsonPath: `${basePath}.mainEntity[${idx}].name`,
            rule: "required_for_rich_result",
            actual: q.name ?? null,
            expected: "Non-empty question text",
          });
        }
        if (!ans || !isNonEmptyString(ans.text)) {
          violations.push({
            jsonPath: `${basePath}.mainEntity[${idx}].acceptedAnswer.text`,
            rule: "required_for_rich_result",
            actual: ans?.text ?? null,
            expected: "Non-empty answer text",
          });
        }
      });
    }
  } else if (primaryType === "BreadcrumbList") {
    if (
      !Array.isArray(node.itemListElement) ||
      node.itemListElement.length === 0
    ) {
      violations.push({
        jsonPath: `${basePath}.itemListElement`,
        rule: "required_for_rich_result",
        actual: node.itemListElement ?? null,
        expected: "Non-empty array of ListItem entries",
      });
    }
  } else if (primaryType === "LocalBusiness") {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Business name string",
      });
    }
    if (!node.address) {
      violations.push({
        jsonPath: `${basePath}.address`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "PostalAddress object (streetAddress, addressLocality, addressCountry)",
      });
    }
    if (!isNonEmptyString(node.telephone)) {
      violations.push({
        jsonPath: `${basePath}.telephone`,
        rule: "recommended",
        actual: node.telephone ?? null,
        expected: "Business phone number (NAP consistency)",
      });
    }
    if (!node.geo) {
      violations.push({
        jsonPath: `${basePath}.geo`,
        rule: "recommended",
        actual: null,
        expected: "GeoCoordinates (latitude, longitude)",
      });
    }
    if (!node.openingHoursSpecification && !node.openingHours) {
      violations.push({
        jsonPath: `${basePath}.openingHoursSpecification`,
        rule: "recommended",
        actual: null,
        expected: "OpeningHoursSpecification array",
      });
    }
  } else if (primaryType === "Organization") {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Organization name string",
      });
    }
    if (!isNonEmptyString(node.url)) {
      violations.push({
        jsonPath: `${basePath}.url`,
        rule: "recommended",
        actual: node.url ?? null,
        expected: "Canonical organization URL",
      });
    }
  } else if (
    primaryType === "SoftwareApplication" ||
    primaryType === "WebApplication" ||
    primaryType === "MobileApplication"
  ) {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Application name string",
      });
    }
    if (!node.offers && !node.aggregateRating) {
      violations.push({
        jsonPath: `${basePath}.offers`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Offer object (price + priceCurrency) or aggregateRating",
      });
    }
    if (!isNonEmptyString(node.applicationCategory)) {
      violations.push({
        jsonPath: `${basePath}.applicationCategory`,
        rule: "recommended",
        actual: node.applicationCategory ?? null,
        expected: 'Category string (e.g., "BusinessApplication", "DeveloperApplication")',
      });
    }
    if (!isNonEmptyString(node.operatingSystem)) {
      violations.push({
        jsonPath: `${basePath}.operatingSystem`,
        rule: "recommended",
        actual: node.operatingSystem ?? null,
        expected: 'OS string (e.g., "Web", "macOS, Windows")',
      });
    }
  } else if (primaryType === "Event") {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Event name string",
      });
    }
    if (!isNonEmptyString(node.startDate)) {
      violations.push({
        jsonPath: `${basePath}.startDate`,
        rule: "required_for_rich_result",
        actual: node.startDate ?? null,
        expected: "ISO 8601 startDate string",
      });
    }
    if (!node.location) {
      violations.push({
        jsonPath: `${basePath}.location`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Place or VirtualLocation object",
      });
    }
  } else if (primaryType === "VideoObject") {
    if (!isNonEmptyString(node.name)) {
      violations.push({
        jsonPath: `${basePath}.name`,
        rule: "required_for_rich_result",
        actual: node.name ?? null,
        expected: "Video title string",
      });
    }
    if (!isNonEmptyString(node.description)) {
      violations.push({
        jsonPath: `${basePath}.description`,
        rule: "required_for_rich_result",
        actual: node.description ?? null,
        expected: "Video description string",
      });
    }
    if (!node.thumbnailUrl) {
      violations.push({
        jsonPath: `${basePath}.thumbnailUrl`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Reachable thumbnail image URL or array of URLs",
      });
    }
    if (!isNonEmptyString(node.uploadDate)) {
      violations.push({
        jsonPath: `${basePath}.uploadDate`,
        rule: "required_for_rich_result",
        actual: node.uploadDate ?? null,
        expected: "ISO 8601 uploadDate string",
      });
    }
  } else if (primaryType === "JobPosting") {
    if (!isNonEmptyString(node.title)) {
      violations.push({
        jsonPath: `${basePath}.title`,
        rule: "required_for_rich_result",
        actual: node.title ?? null,
        expected: "Job title string",
      });
    }
    if (!isNonEmptyString(node.description)) {
      violations.push({
        jsonPath: `${basePath}.description`,
        rule: "required_for_rich_result",
        actual: node.description ?? null,
        expected: "Job description HTML/text",
      });
    }
    if (!isNonEmptyString(node.datePosted)) {
      violations.push({
        jsonPath: `${basePath}.datePosted`,
        rule: "required_for_rich_result",
        actual: node.datePosted ?? null,
        expected: "ISO 8601 datePosted string",
      });
    }
    if (!node.hiringOrganization) {
      violations.push({
        jsonPath: `${basePath}.hiringOrganization`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Organization object with name",
      });
    }
    if (!node.jobLocation && node.jobLocationType !== "TELECOMMUTE") {
      violations.push({
        jsonPath: `${basePath}.jobLocation`,
        rule: "required_for_rich_result",
        actual: null,
        expected: 'Place object or jobLocationType: "TELECOMMUTE"',
      });
    }
  } else if (primaryType === "Review") {
    if (!node.itemReviewed) {
      violations.push({
        jsonPath: `${basePath}.itemReviewed`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Reviewed Thing/Product/Organization object",
      });
    }
    if (!node.author) {
      violations.push({
        jsonPath: `${basePath}.author`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Author Person or Organization",
      });
    }
    const rr = node.reviewRating as Record<string, unknown> | undefined;
    if (!rr || rr.ratingValue === undefined) {
      violations.push({
        jsonPath: `${basePath}.reviewRating.ratingValue`,
        rule: "required_for_rich_result",
        actual: rr?.ratingValue ?? null,
        expected: "Numeric ratingValue inside reviewRating",
      });
    }
  } else if (primaryType === "AggregateRating") {
    if (node.ratingValue === undefined) {
      violations.push({
        jsonPath: `${basePath}.ratingValue`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Numeric average ratingValue",
      });
    }
    if (node.ratingCount === undefined && node.reviewCount === undefined) {
      violations.push({
        jsonPath: `${basePath}.ratingCount`,
        rule: "required_for_rich_result",
        actual: null,
        expected: "Positive integer ratingCount or reviewCount",
      });
    }
  }

  if (violations.length === 0) return null;

  return {
    schemaType: primaryType,
    scriptSelector,
    violations,
    excerpt: JSON.stringify(node).slice(0, 235),
  };
}

export function validateJsonLdBlocks(
  scripts: RenderedPageSnapshot["jsonLdScripts"]
): SchemaEvidenceItem[] {
  const issues: SchemaEvidenceItem[] = [];

  for (const script of scripts) {
    if (!script.raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(script.raw);
    } catch (err) {
      issues.push({
        schemaType: "InvalidJSON",
        scriptSelector: script.selector,
        violations: [
          {
            jsonPath: "$",
            rule: "syntax_error",
            actual: err instanceof Error ? err.message : "Invalid JSON",
            expected: "Valid JSON-LD syntax",
          },
        ],
        excerpt: script.raw.slice(0, 235),
      });
      continue;
    }

    const rootNodes: Array<{ obj: Record<string, unknown>; path: string }> = [];
    const collectNodes = (val: unknown, currentPath: string) => {
      if (Array.isArray(val)) {
        val.forEach((entry, i) => collectNodes(entry, `${currentPath}[${i}]`));
        return;
      }
      if (!val || typeof val !== "object") return;
      const obj = val as Record<string, unknown>;
      if (Array.isArray(obj["@graph"])) {
        obj["@graph"].forEach((g, i) =>
          collectNodes(g, `${currentPath}.@graph[${i}]`)
        );
      } else {
        rootNodes.push({ obj, path: currentPath });
      }
    };

    collectNodes(parsed, "$");
    for (const entry of rootNodes) {
      const violation = validateSchemaNode(
        entry.obj,
        script.selector,
        entry.path
      );
      if (violation) {
        issues.push(violation);
      }
    }
  }

  return issues;
}

/**
 * Extracts up to 5 image/logo/thumbnailUrl references declared in JSON-LD scripts
 * so we can verify HTTP 200 reachability using the shared imageReachabilityCache.
 */
export function extractSchemaImageCandidates(
  scripts: RenderedPageSnapshot["jsonLdScripts"],
  maxUrls = 5
): Array<{
  scriptSelector: string;
  schemaType: string;
  jsonPath: string;
  url: string;
}> {
  const out: Array<{
    scriptSelector: string;
    schemaType: string;
    jsonPath: string;
    url: string;
  }> = [];
  const seen = new Set<string>();

  for (const script of scripts) {
    if (!script.raw || out.length >= maxUrls) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(script.raw);
    } catch {
      continue;
    }

    const walk = (val: unknown, currentPath: string) => {
      if (out.length >= maxUrls) return;
      if (Array.isArray(val)) {
        val.forEach((entry, i) => walk(entry, `${currentPath}[${i}]`));
        return;
      }
      if (!val || typeof val !== "object") return;
      const obj = val as Record<string, unknown>;
      if (Array.isArray(obj["@graph"])) {
        obj["@graph"].forEach((g, i) => walk(g, `${currentPath}.@graph[${i}]`));
        return;
      }
      const schemaType = getTypeList(obj)[0] ?? "SchemaNode";
      for (const field of ["image", "logo", "thumbnailUrl"] as const) {
        if (obj[field] === undefined) continue;
        for (const u of extractImageUrlsFromField(obj[field])) {
          if (out.length >= maxUrls || seen.has(u)) continue;
          seen.add(u);
          out.push({
            scriptSelector: script.selector,
            schemaType,
            jsonPath: `${currentPath}.${field}`,
            url: u,
          });
        }
      }
    };

    walk(parsed, "$");
  }

  return out;
}

async function verifyImageReachable(
  rawImageUrl: string,
  baseUrl: string,
  bypassCache = false
) {
  let resolved: string;
  try {
    resolved = new URL(rawImageUrl, baseUrl).toString();
  } catch {
    return {
      ok: false,
      status: null,
      contentType: "",
      error: "Invalid image URL",
    };
  }

  return imageReachabilityCache.getOrFetch(
    resolved,
    async () => {
      try {
        let res = await fetch(resolved, {
          method: "HEAD",
          headers: { "User-Agent": DEFAULT_USER_AGENT },
          signal: AbortSignal.timeout(5_000),
        });
        if (res.status === 405 || res.status === 501) {
          await res.body?.cancel().catch(() => undefined);
          res = await fetch(resolved, {
            method: "GET",
            headers: { "User-Agent": DEFAULT_USER_AGENT },
            signal: AbortSignal.timeout(5_000),
          });
        }
        const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
        await res.body?.cancel().catch(() => undefined);
        const isImg = contentType.length === 0 || contentType.includes("image/");
        return { ok: res.ok && isImg, status: res.status, contentType };
      } catch (err) {
        return {
          ok: false,
          status: null,
          contentType: "",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    },
    { bypassCache }
  );
}

export async function evaluateOnPageRich(params: {
  rendered: RenderedPageSnapshot;
  device: "mobile" | "desktop";
  siteType: SiteType;
  securityHeaders?: SecurityHeadersSnapshot;
  verifyOgImage?: boolean;
  verifySchemaImages?: boolean;
  noCache?: boolean;
}): Promise<CustomCategoryEvaluation> {
  const {
    rendered,
    device,
    siteType,
    securityHeaders,
    verifyOgImage = true,
    verifySchemaImages = verifyOgImage,
    noCache = false,
  } = params;

  // 1. title-pixel-width
  const maxTitlePx = device === "mobile" ? 580 : 600;
  const maxDescPx = device === "mobile" ? 680 : 920;
  const pixelProblems: string[] = [];

  if (!rendered.title) {
    pixelProblems.push("Missing <title>");
  } else if (rendered.titlePxWidth > maxTitlePx) {
    pixelProblems.push(
      `<title> is ${rendered.titlePxWidth}px (exceeds ${maxTitlePx}px ${device} SERP limit)`
    );
  } else if (rendered.titlePxWidth < 120) {
    pixelProblems.push(`<title> is very short (${rendered.titlePxWidth}px)`);
  }

  if (rendered.metaDescription && rendered.metaDescriptionPxWidth > maxDescPx) {
    pixelProblems.push(
      `meta description is ${rendered.metaDescriptionPxWidth}px (exceeds ${maxDescPx}px ${device} SERP limit)`
    );
  }

  const titlePixelAudit: CustomAuditEntry = {
    id: "title-pixel-width",
    title: "Title and Meta Description fit Google SERP pixel width limits",
    description: `Keep <title> within ${maxTitlePx}px (~55 chars) and meta description within ${maxDescPx}px (~155 chars) to prevent truncation in ${device} search results.`,
    score: pixelProblems.length === 0 ? 1 : 0.5,
    scoreDisplayMode: "numeric",
    weight: 6,
    renderOrigin: "ssr",
    displayValue:
      pixelProblems.length > 0
        ? pixelProblems.join("; ")
        : `title ${rendered.titlePxWidth}px / desc ${rendered.metaDescriptionPxWidth}px`,
  };

  // 2. heading-hierarchy
  const headingItems: DomEvidenceItem[] = [];
  const h1s = rendered.headings.filter((h) => h.level === 1);

  if (h1s.length === 0) {
    headingItems.push({
      node: {
        selector: "document",
        nodeLabel: "Missing primary <h1> heading",
      },
      text: "Page has 0 <h1> elements; add one descriptive <h1> describing the main topic.",
    });
  } else if (h1s.length > 1) {
    for (const extra of h1s.slice(1)) {
      headingItems.push({
        node: {
          selector: extra.selector,
          snippet: extra.snippet,
          nodeLabel: `Duplicate <h1>: ${extra.text}`,
        },
        text: "Multiple <h1> elements detected; demote secondary headings to <h2>.",
      });
    }
  }

  let prevLevel = 0;
  for (const h of rendered.headings) {
    if (prevLevel > 0 && h.level > prevLevel + 1) {
      headingItems.push({
        node: {
          selector: h.selector,
          snippet: h.snippet,
          nodeLabel: `Skipped level H${prevLevel} -> H${h.level}: ${h.text}`,
        },
        text: `Heading level jumps from <h${prevLevel}> to <h${h.level}>.`,
      });
    }
    prevLevel = h.level;
  }

  const headingAudit: CustomAuditEntry = {
    id: "heading-hierarchy",
    title: "Heading hierarchy has a single H1 and no skipped levels",
    description:
      "Use exactly one <h1> per page and maintain sequential heading levels (H1 -> H2 -> H3) without skipping levels.",
    score: headingItems.length === 0 ? 1 : h1s.length === 0 ? 0 : 0.5,
    scoreDisplayMode: "numeric",
    weight: 5,
    renderOrigin: "ssr",
    displayValue:
      headingItems.length > 0
        ? `${headingItems.length} heading hierarchy issue(s)`
        : undefined,
    ...(headingItems.length > 0
      ? {
          details: {
            type: "table",
            seoEvidenceType: "dom",
            renderOrigin: "ssr",
            headings: [
              { key: "node", valueType: "node", label: "Element" },
              { key: "text", valueType: "text", label: "Issue" },
            ],
            items: headingItems,
          },
        }
      : {}),
  };

  // 3. social-open-graph
  const ogMissing: string[] = [];
  if (!rendered.openGraph["og:title"]) ogMissing.push("og:title");
  if (!rendered.openGraph["og:description"]) ogMissing.push("og:description");
  if (!rendered.openGraph["og:image"]) ogMissing.push("og:image");
  if (!rendered.openGraph["twitter:card"]) ogMissing.push("twitter:card");

  let ogImageBrokenMsg: string | null = null;
  if (verifyOgImage && rendered.openGraph["og:image"]) {
    const check = await verifyImageReachable(
      rendered.openGraph["og:image"],
      rendered.finalUrl,
      noCache
    );
    if (!check.ok) {
      ogImageBrokenMsg = check.error
        ? `og:image unreachable (${check.error})`
        : `og:image returned HTTP ${check.status} (${check.contentType || "unknown type"})`;
    }
  }

  const ogIssuesSummary: string[] = [];
  if (ogMissing.length > 0) ogIssuesSummary.push(`Missing: ${ogMissing.join(", ")}`);
  if (ogImageBrokenMsg) ogIssuesSummary.push(ogImageBrokenMsg);

  const ogAudit: CustomAuditEntry = {
    id: "social-open-graph",
    title: "Open Graph and Twitter Card tags are complete with a reachable og:image",
    description:
      "Provide og:title, og:description, twitter:card, and a valid HTTP 200 og:image for rich social previews.",
    score: ogIssuesSummary.length === 0 ? 1 : ogImageBrokenMsg ? 0 : 0.5,
    scoreDisplayMode: "numeric",
    weight: 5,
    renderOrigin: "ssr",
    displayValue:
      ogIssuesSummary.length > 0 ? ogIssuesSummary.join("; ") : undefined,
  };

  // 4. schema-rich-results (expanded types + 2023-2026 deprecations + image HTTP 200 check)
  const schemaIssues = validateJsonLdBlocks(rendered.jsonLdScripts);

  if (verifySchemaImages && rendered.jsonLdScripts.length > 0) {
    const imgCandidates = extractSchemaImageCandidates(rendered.jsonLdScripts, 5);
    const imgChecks = await Promise.all(
      imgCandidates.map(async (c) => ({
        candidate: c,
        check: await verifyImageReachable(c.url, rendered.finalUrl, noCache),
      }))
    );

    for (const { candidate, check } of imgChecks) {
      if (check.ok) continue;
      const violation: SchemaViolationItem = {
        jsonPath: candidate.jsonPath,
        rule: "required_for_rich_result",
        actual: check.error
          ? `${candidate.url} (${check.error})`
          : `${candidate.url} (HTTP ${check.status})`,
        expected: "Reachable HTTP 200 image/* URL declared in JSON-LD",
      };
      const existing = schemaIssues.find(
        (i) =>
          i.scriptSelector === candidate.scriptSelector &&
          i.schemaType === candidate.schemaType
      );
      if (existing) {
        existing.violations.push(violation);
      } else {
        schemaIssues.push({
          schemaType: candidate.schemaType,
          scriptSelector: candidate.scriptSelector,
          violations: [violation],
          excerpt: JSON.stringify({
            "@type": candidate.schemaType,
            image: candidate.url,
          }).slice(0, 235),
        });
      }
    }
  }

  const hasSchemaScripts = rendered.jsonLdScripts.length > 0;
  const hasHardSchemaFailure = schemaIssues.some((item) =>
    item.violations.some(
      (v) =>
        v.rule === "required_for_rich_result" ||
        v.rule === "syntax_error" ||
        v.rule === "invalid_enum"
    )
  );

  const schemaAudit: CustomAuditEntry = {
    id: "schema-rich-results",
    title:
      "Structured Data (JSON-LD) satisfies active Google Rich Results rules (2026)",
    description:
      "Validate JSON-LD syntax, required properties (Product, Article, LocalBusiness, SoftwareApplication, Event, VideoObject, JobPosting, Review, BreadcrumbList), image HTTP 200 reachability, and flag retired types.",
    score: !hasSchemaScripts
      ? null
      : schemaIssues.length === 0
        ? 1
        : hasHardSchemaFailure
          ? 0
          : 0.5,
    scoreDisplayMode: !hasSchemaScripts ? "notApplicable" : "numeric",
    weight: 9,
    renderOrigin: "ssr",
    displayValue:
      schemaIssues.length > 0
        ? `${schemaIssues.length} JSON-LD block(s) with Rich Results issues or deprecated types`
        : undefined,
    ...(schemaIssues.length > 0
      ? {
          details: {
            type: "list",
            seoEvidenceType: "schema",
            renderOrigin: "ssr",
            items: schemaIssues,
          },
        }
      : {}),
  };

  // 5. media-optimization (CLS dimensions, above-the-fold lazy, >200KB non-WebP/AVIF)
  const mediaItems: DomEvidenceItem[] = [];
  for (const img of rendered.mediaAssets ?? []) {
    if (!img.src || img.src.startsWith("data:")) continue;
    const reasons: string[] = [];

    if (img.isAboveFold && img.loadingAttr === "lazy") {
      reasons.push('Above-the-fold image has loading="lazy" (hurts LCP)');
    }
    if (!img.hasWidthAttr || !img.hasHeightAttr) {
      reasons.push("Missing explicit width/height or aspect-ratio (CLS risk)");
    }
    if (
      img.transferSizeBytes > MAX_LEGACY_IMAGE_BYTES &&
      !MODERN_IMAGE_EXT_RE.test(img.src)
    ) {
      const kb = Math.round(img.transferSizeBytes / 1024);
      reasons.push(`Oversized legacy image (${kb}KB > 200KB; convert to WebP/AVIF)`);
    }

    if (reasons.length > 0) {
      mediaItems.push({
        node: {
          selector: img.selector,
          snippet: img.snippet,
          nodeLabel: reasons.join("; ").slice(0, 100),
        },
        text: reasons.join("; "),
        href: img.src,
      });
    }
  }

  const hasMediaData = Array.isArray(rendered.mediaAssets);
  const hasAboveFoldLazy = (rendered.mediaAssets ?? []).some(
    (m) => m.isAboveFold && m.loadingAttr === "lazy"
  );
  const mediaAudit: CustomAuditEntry = {
    id: "media-optimization",
    title:
      "Images define dimensions, avoid above-the-fold lazy-loading, and use modern formats",
    description:
      'Reserve width/height to prevent CLS, remove loading="lazy" on above-the-fold hero images, and compress >200KB assets to WebP/AVIF.',
    score: !hasMediaData
      ? null
      : mediaItems.length === 0
        ? 1
        : hasAboveFoldLazy
          ? 0
          : 0.5,
    scoreDisplayMode: !hasMediaData ? "notApplicable" : "numeric",
    weight: 6,
    renderOrigin: "ssr",
    displayValue:
      mediaItems.length > 0
        ? `${mediaItems.length} image asset(s) need optimization`
        : hasMediaData
          ? "All sampled images optimized"
          : undefined,
    ...(mediaItems.length > 0
      ? {
          details: {
            type: "table",
            seoEvidenceType: "dom",
            renderOrigin: "ssr",
            headings: [
              { key: "node", valueType: "node", label: "Element" },
              { key: "text", valueType: "text", label: "Issue" },
            ],
            items: mediaItems,
          },
        }
      : {}),
  };

  // 6. content-eeat-citability
  const eeatGaps: string[] = [];
  const minWords = siteType === "publisher" ? 400 : 200;
  if (rendered.wordCount < minWords) {
    eeatGaps.push(
      `Thin content (${rendered.wordCount} words; recommend >=${minWords} for ${siteType})`
    );
  }
  if (siteType === "publisher") {
    if (!rendered.eeatSignals.hasAuthorSignal) {
      eeatGaps.push("Missing visible author byline / rel=author signal");
    }
    if (!rendered.eeatSignals.hasDateSignal) {
      eeatGaps.push("Missing published/modified date (<time datetime> or meta)");
    }
  }
  if (rendered.eeatSignals.trustLinksFound.length < 2) {
    eeatGaps.push(
      `Low trust navigation signals (${rendered.eeatSignals.trustLinksFound.join(", ") || "none"} found; add About/Contact/Privacy links)`
    );
  }
  if (
    rendered.eeatSignals.conciseAnswerParagraphs === 0 &&
    rendered.eeatSignals.listOrTableCount === 0 &&
    rendered.wordCount >= 150
  ) {
    eeatGaps.push(
      "Low passage citability (add concise 40-100 word answer paragraphs, bullet lists, or summary tables)"
    );
  }

  const eeatAudit: CustomAuditEntry = {
    id: "content-eeat-citability",
    title: "Content demonstrates E-E-A-T trust signals and answer-engine citability",
    description:
      "Provide sufficient substantive copy, clear author/date attribution on editorial pages, trust links (About/Contact/Privacy), and scannable answer passages.",
    score: eeatGaps.length === 0 ? 1 : eeatGaps.length >= 3 ? 0 : 0.5,
    scoreDisplayMode: "numeric",
    weight: 5,
    renderOrigin: "ssr",
    displayValue:
      eeatGaps.length > 0
        ? eeatGaps.join("; ")
        : `${rendered.wordCount} words, ${rendered.eeatSignals.trustLinksFound.length} trust links, ${rendered.eeatSignals.conciseAnswerParagraphs} citable passages`,
  };

  // 7. security-headers
  const isHttps = rendered.finalUrl.startsWith("https://");
  const missingSec: string[] = [];
  if (securityHeaders) {
    if (isHttps && !securityHeaders.strictTransportSecurity) {
      missingSec.push("Strict-Transport-Security");
    }
    if (
      !securityHeaders.xContentTypeOptions ||
      !securityHeaders.xContentTypeOptions.toLowerCase().includes("nosniff")
    ) {
      missingSec.push("X-Content-Type-Options: nosniff");
    }
    const hasFrameGuard =
      Boolean(securityHeaders.xFrameOptions) ||
      Boolean(
        securityHeaders.contentSecurityPolicy
          ?.toLowerCase()
          .includes("frame-ancestors")
      );
    if (!hasFrameGuard) {
      missingSec.push("X-Frame-Options or CSP frame-ancestors");
    }
    if (!securityHeaders.referrerPolicy) {
      missingSec.push("Referrer-Policy");
    }
  }

  const securityAudit: CustomAuditEntry = {
    id: "security-headers",
    title: "HTTP response includes baseline security headers",
    description:
      "Serve HSTS (on HTTPS), X-Content-Type-Options: nosniff, clickjacking protection (CSP frame-ancestors or X-Frame-Options), and Referrer-Policy.",
    score: !securityHeaders
      ? null
      : missingSec.length === 0
        ? 1
        : 0.5,
    scoreDisplayMode: !securityHeaders ? "notApplicable" : "numeric",
    weight: 4,
    renderOrigin: "http-header",
    displayValue:
      missingSec.length > 0
        ? `Missing headers: ${missingSec.join(", ")}`
        : securityHeaders
          ? "Baseline security headers present"
          : undefined,
  };

  return {
    id: "onpage-rich",
    title: "On-Page, Media, E-E-A-T, Security & Rich Results",
    audits: [
      titlePixelAudit,
      headingAudit,
      ogAudit,
      schemaAudit,
      mediaAudit,
      eeatAudit,
      securityAudit,
    ],
  };
}
