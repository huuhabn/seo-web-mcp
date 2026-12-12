import { z } from "zod";

export const WpSeoPluginEnum = z.enum([
  "auto",
  "yoast",
  "rank-math",
  "aioseo",
  "seopress",
]);

export const WpRestToolInputSchema = z.object({
  action: z.enum([
    "resolve-url",
    "update-seo-meta",
    "update-media-alt",
    "inspect-blocks",
    "create-draft",
    "upload-media",
    "publish-draft",
    "list-categories",
  ]),
  siteUrl: z
    .string()
    .url()
    .optional()
    .describe("WordPress site origin (defaults to WP_SITE_URL env var)."),
  url: z
    .string()
    .url()
    .optional()
    .describe("Target page or media URL (for resolve-url)."),
  postId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("WordPress post/page ID (for update-seo-meta or inspect-blocks)."),
  postType: z
    .enum(["posts", "pages"])
    .default("posts")
    .describe("WordPress REST resource endpoint: posts or pages."),
  attachmentId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("WordPress Media attachment ID (for update-media-alt)."),
  seoPlugin: WpSeoPluginEnum.default("auto"),
  seoTitle: z.string().max(120).optional(),
  metaDesc: z.string().max(200).optional(),
  focusKeyword: z
    .string()
    .max(120)
    .optional()
    .describe("Primary focus keyword for Rank Math (rank_math_focus_keyword) or Yoast SEO (_yoast_wpseo_focuskw)."),
  canonical: z.string().url().optional(),
  altText: z.string().max(160).optional(),
  title: z.string().max(200).optional().describe("Post title (for create-draft)."),
  content: z.string().optional().describe("Post HTML or Markdown content (for create-draft)."),
  slug: z.string().max(200).optional().describe("Optional URL slug (for create-draft)."),
  excerpt: z.string().max(400).optional().describe("Optional excerpt (for create-draft)."),
  lang: z
    .string()
    .min(2)
    .max(10)
    .optional()
    .describe("Optional language code for Polylang/WPML (e.g., en, ko, vi)."),
  featuredMediaId: z
    .number()
    .int()
    .positive()
    .optional()
    .describe("Optional WordPress Media attachment ID for featured thumbnail (for create-draft)."),
  categoryIds: z
    .array(z.number().int().positive())
    .optional()
    .describe("Optional WordPress category IDs to assign (for create-draft)."),
  categories: z
    .array(z.string().min(1))
    .optional()
    .describe("Optional category names to resolve or create automatically (for create-draft)."),
  filePath: z
    .string()
    .optional()
    .describe("Local image file path to upload to WordPress Media Library (for upload-media)."),
  mediaTitle: z
    .string()
    .max(200)
    .optional()
    .describe("Optional title for uploaded media (for upload-media)."),
  confirmPublish: z
    .boolean()
    .optional()
    .describe("Must be true after explicit user approval (for publish-draft)."),
});

export type WpRestToolInput = z.input<typeof WpRestToolInputSchema>;
