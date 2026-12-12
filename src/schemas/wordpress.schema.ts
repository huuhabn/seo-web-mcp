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
  canonical: z.string().url().optional(),
  altText: z.string().max(160).optional(),
});

export type WpRestToolInput = z.input<typeof WpRestToolInputSchema>;
