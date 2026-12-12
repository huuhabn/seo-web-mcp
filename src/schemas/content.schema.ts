import { z } from "zod";

export const SearchIntentEnum = z.enum([
  "informational",
  "commercial",
  "transactional",
  "navigational",
]);

export const TargetLanguageSchema = z.object({
  lang: z.string().min(2).max(10).describe("Language code (e.g., vi, en, ja)."),
  country: z.string().min(2).max(5).default("vn").describe("Google gl country code (e.g., vn, us, jp)."),
  keyword: z.string().min(1).optional().describe("Localized keyword for this language (defaults to primary keyword)."),
});

export const ContentBriefInputSchema = z.object({
  keyword: z.string().min(1).describe("Primary target keyword or topic."),
  url: z
    .string()
    .optional()
    .describe("Target site or domain (used for multilingual hreflang detection, internal link suggestions & GSC context)."),
  country: z.string().min(2).max(5).default("vn"),
  lang: z.string().min(2).max(10).default("vi"),
  languages: z
    .array(TargetLanguageSchema)
    .max(6)
    .optional()
    .describe("Optional list of target languages for multilingual sites (e.g., [{lang:'vi',country:'vn'},{lang:'en',country:'us'}])."),
  competitorUrls: z
    .array(z.string().url())
    .max(10)
    .optional()
    .describe("Optional explicit competitor URLs (bypasses SERP lookup if provided)."),
  maxCompetitors: z.number().int().min(1).max(10).default(5),
  includeGsc: z.boolean().default(true),
  includeInternalLinks: z.boolean().default(true),
  baseDir: z.string().optional(),
});

export const CompetitorOutlineSchema = z.object({
  url: z.string(),
  title: z.string(),
  wordCount: z.number().int().min(0),
  h1: z.array(z.string()),
  h2: z.array(z.string()),
  h3: z.array(z.string()),
  imageCount: z.number().int().min(0),
  schemaTypes: z.array(z.string()),
});

export const DetectedLanguageSchema = z.object({
  hreflang: z.string(),
  lang: z.string(),
  url: z.string(),
});

export const LocalizedBriefSliceSchema = z.object({
  lang: z.string(),
  country: z.string(),
  keyword: z.string(),
  serpSource: z.enum(["serper", "serpapi", "dataforseo", "puppeteer", "manual"]),
  searchIntent: SearchIntentEnum,
  targetWordCount: z.object({
    min: z.number().int().min(0),
    recommended: z.number().int().min(0),
    max: z.number().int().min(0),
  }),
  recommendedTitlePatterns: z.array(z.string()),
  headingOutline: z.array(
    z.object({
      level: z.enum(["H1", "H2", "H3"]),
      text: z.string(),
    })
  ),
  paaQuestions: z.array(z.string()),
  semanticTerms: z.array(z.string()),
  internalLinkCandidates: z.array(z.string()),
});

export const ContentBriefOutputSchema = z.object({
  keyword: z.string(),
  country: z.string(),
  lang: z.string(),
  isMultilingualSite: z.boolean().default(false),
  detectedLanguages: z.array(DetectedLanguageSchema).default([]),
  serpSource: z.enum(["serper", "serpapi", "dataforseo", "puppeteer", "manual"]),
  searchIntent: SearchIntentEnum,
  targetWordCount: z.object({
    min: z.number().int().min(0),
    recommended: z.number().int().min(0),
    max: z.number().int().min(0),
  }),
  recommendedTitlePatterns: z.array(z.string()),
  headingOutline: z.array(
    z.object({
      level: z.enum(["H1", "H2", "H3"]),
      text: z.string(),
    })
  ),
  paaQuestions: z.array(z.string()),
  semanticTerms: z.array(z.string()),
  gscRelatedQueries: z.array(
    z.object({
      query: z.string(),
      impressions: z.number().int(),
      position: z.number(),
    })
  ),
  internalLinkCandidates: z.array(z.string()),
  schemaRecommendations: z.array(z.string()),
  eeatChecklist: z.array(z.string()),
  competitorsAnalyzed: z.array(CompetitorOutlineSchema),
  localizedBriefs: z.array(LocalizedBriefSliceSchema).default([]),
  runtimeErrors: z.array(z.string()),
});

export const ContentScoreInputSchema = z.object({
  keyword: z.string().min(1),
  lang: z.string().min(2).max(10).default("vi").describe("Article language code (e.g., vi, en, ja)."),
  secondaryKeywords: z.array(z.string()).default([]),
  title: z.string().min(1),
  metaDescription: z.string().default(""),
  content: z.string().min(1).describe("Article body in Markdown or HTML."),
  targetWordCount: z.number().int().min(100).default(1200),
  paaQuestions: z.array(z.string()).default([]),
  jsonLd: z
    .string()
    .optional()
    .describe("Optional JSON-LD string to validate Article/FAQPage schema."),
});

export const ContentScoreCheckSchema = z.object({
  id: z.string(),
  category: z.enum(["onpage", "structure", "eeat-geo", "schema"]),
  passed: z.boolean(),
  severity: z.enum(["critical", "warning", "info"]),
  detail: z.string(),
});

export const ContentScoreOutputSchema = z.object({
  keyword: z.string(),
  score: z.number().int().min(0).max(100),
  grade: z.enum(["A", "B", "C", "D"]),
  metrics: z.object({
    wordCount: z.number().int().min(0),
    titleLength: z.number().int().min(0),
    metaLength: z.number().int().min(0),
    keywordDensityPct: z.number().min(0),
    h1Count: z.number().int().min(0),
    h2Count: z.number().int().min(0),
    h3Count: z.number().int().min(0),
    internalLinksCount: z.number().int().min(0),
    externalLinksCount: z.number().int().min(0),
    imagesCount: z.number().int().min(0),
    imagesMissingAlt: z.number().int().min(0),
  }),
  checks: z.array(ContentScoreCheckSchema),
  fixes: z.array(z.string()),
});

export type SearchIntent = z.infer<typeof SearchIntentEnum>;
export type CompetitorOutline = z.infer<typeof CompetitorOutlineSchema>;
export type ContentBriefInput = z.input<typeof ContentBriefInputSchema>;
export type ContentBriefOutput = z.infer<typeof ContentBriefOutputSchema>;
export type ContentScoreInput = z.input<typeof ContentScoreInputSchema>;
export type ContentScoreOutput = z.infer<typeof ContentScoreOutputSchema>;
