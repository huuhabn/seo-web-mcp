import type { z } from "zod";
import type {
  CategoryEnum,
  RenderOriginEnum,
  SiteTypeEnum,
} from "../../schemas/audit.schema.js";

export type SeoCategory = z.infer<typeof CategoryEnum>;
export type RenderOrigin = z.infer<typeof RenderOriginEnum>;
export type SiteType = z.infer<typeof SiteTypeEnum>;

export interface HeadingNodeInfo {
  level: number;
  text: string;
  selector: string;
  snippet: string;
}

export interface JsonLdScriptInfo {
  selector: string;
  raw: string;
}

export interface MediaAssetInfo {
  selector: string;
  snippet: string;
  src: string;
  hasWidthAttr: boolean;
  hasHeightAttr: boolean;
  loadingAttr: string | null;
  isAboveFold: boolean;
  naturalWidth: number;
  naturalHeight: number;
  transferSizeBytes: number;
}

export interface RenderedPageSnapshot {
  finalUrl: string;
  title: string | null;
  titlePxWidth: number;
  metaDescription: string | null;
  metaDescriptionPxWidth: number;
  canonical: string | null;
  h1Text: string | null;
  headings: HeadingNodeInfo[];
  jsonLdScripts: JsonLdScriptInfo[];
  openGraph: Record<string, string>;
  internalLinksCount: number;
  mainTextLength: number;
  wordCount: number;
  htmlLength: number;
  landmarks: {
    hasMain: boolean;
    hasArticle: boolean;
    hasHeader: boolean;
    hasNav: boolean;
  };
  eeatSignals: {
    hasAuthorSignal: boolean;
    hasDateSignal: boolean;
    trustLinksFound: string[];
    listOrTableCount: number;
    conciseAnswerParagraphs: number;
  };
  agenticSignals: {
    webMcpToolsCount: number;
    formsCount: number;
    hasCartOrPriceSignal: boolean;
    hasPricingNavSignal: boolean;
  };
  mediaAssets?: MediaAssetInfo[];
}

export interface SsrDiffEvidenceItem {
  field: string;
  diffKind: "missing_in_ssr" | "changed_by_js" | "missing_in_csr";
  rawHtml: string | null;
  renderedDom: string | null;
  hydrationHint: string;
}

export interface SchemaViolationItem {
  jsonPath: string;
  rule:
    | "required_for_rich_result"
    | "recommended"
    | "invalid_type"
    | "invalid_enum"
    | "syntax_error"
    | "deprecated_rich_result";
  actual: unknown;
  expected: string;
}

export interface SchemaEvidenceItem {
  schemaType: string;
  scriptSelector: string;
  violations: SchemaViolationItem[];
  excerpt: string;
}

export interface DomEvidenceItem {
  node: {
    selector: string;
    snippet?: string;
    nodeLabel?: string;
  };
  text?: string;
  href?: string;
}

export type CustomAuditDetails =
  | {
      type: "list";
      seoEvidenceType: "ssr-diff";
      renderOrigin?: RenderOrigin;
      items: SsrDiffEvidenceItem[];
    }
  | {
      type: "list";
      seoEvidenceType: "schema";
      renderOrigin?: RenderOrigin;
      items: SchemaEvidenceItem[];
    }
  | {
      type: "table";
      seoEvidenceType?: "dom";
      renderOrigin?: RenderOrigin;
      headings?: Array<{ key: string | null; valueType: string; label: string }>;
      items: DomEvidenceItem[];
    };

export interface CustomAuditEntry {
  id: string;
  title: string;
  description: string;
  score: number | null;
  scoreDisplayMode: "binary" | "numeric" | "notApplicable" | "error";
  displayValue?: string;
  errorMessage?: string;
  weight: number;
  renderOrigin?: RenderOrigin;
  details?: CustomAuditDetails;
}

export interface CustomCategoryEvaluation {
  id: "ssr-parity" | "onpage-rich" | "ai-geo";
  title: string;
  audits: CustomAuditEntry[];
}
