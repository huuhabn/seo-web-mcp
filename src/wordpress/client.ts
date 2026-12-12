import { DEFAULT_USER_AGENT } from "../crawl/url-utils.js";
import {
  WpRestToolInputSchema,
  type WpRestToolInput,
} from "../schemas/wordpress.schema.js";
import {
  inspectElementorData,
  inspectGutenbergContent,
  type WpBlockSeoFinding,
} from "./inspector.js";

function resolveWpSiteUrl(explicit?: string): string {
  const raw = explicit || process.env.WP_SITE_URL;
  if (!raw || raw.trim().length === 0) {
    throw new Error(
      "WordPress site URL is required. Pass siteUrl or set WP_SITE_URL environment variable."
    );
  }
  return new URL(raw).origin;
}

export function resolveWpAuthHeader(): string {
  const token = process.env.WP_MCP_AUTH_TOKEN?.trim();
  if (token) {
    if (/^(Basic|Bearer)\s+/i.test(token)) {
      return token;
    }
    return `Basic ${token}`;
  }

  const user = process.env.WP_USERNAME?.trim();
  const appPass = process.env.WP_APP_PASSWORD?.trim();
  if (user && appPass) {
    const encoded = Buffer.from(`${user}:${appPass}`, "utf-8").toString("base64");
    return `Basic ${encoded}`;
  }

  throw new Error(
    "WordPress authentication missing. Set WP_MCP_AUTH_TOKEN (e.g., 'Basic <base64>') or WP_USERNAME + WP_APP_PASSWORD."
  );
}

async function wpFetchJson<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const auth = resolveWpAuthHeader();
  const res = await fetch(url, {
    ...init,
    headers: {
      "User-Agent": DEFAULT_USER_AGENT,
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: auth,
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `WordPress REST API HTTP ${res.status} on ${url}: ${body.slice(0, 240)}`
    );
  }

  return (await res.json()) as T;
}

function extractSlugFromUrl(targetUrl: string): string {
  const { pathname } = new URL(targetUrl);
  const parts = pathname.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

function stripThumbnailDimensions(filename: string): string {
  return filename.replace(/-\d+x\d+(?=\.[^.]+$)/, "");
}

function buildSeoMetaPayload(params: {
  seoPlugin: "auto" | "yoast" | "rank-math" | "aioseo" | "seopress";
  seoTitle?: string;
  metaDesc?: string;
  canonical?: string;
}): Record<string, string> {
  const meta: Record<string, string> = {};
  const targets =
    params.seoPlugin === "auto"
      ? (["yoast", "rank-math", "aioseo", "seopress"] as const)
      : ([params.seoPlugin] as const);

  for (const plugin of targets) {
    if (plugin === "yoast") {
      if (params.seoTitle) meta._yoast_wpseo_title = params.seoTitle;
      if (params.metaDesc) meta._yoast_wpseo_metadesc = params.metaDesc;
      if (params.canonical) meta._yoast_wpseo_canonical = params.canonical;
    } else if (plugin === "rank-math") {
      if (params.seoTitle) meta.rank_math_title = params.seoTitle;
      if (params.metaDesc) meta.rank_math_description = params.metaDesc;
      if (params.canonical) meta.rank_math_canonical_url = params.canonical;
    } else if (plugin === "aioseo") {
      if (params.seoTitle) meta._aioseo_title = params.seoTitle;
      if (params.metaDesc) meta._aioseo_description = params.metaDesc;
      if (params.canonical) meta._aioseo_canonical_url = params.canonical;
    } else if (plugin === "seopress") {
      if (params.seoTitle) meta._seopress_titles_title = params.seoTitle;
      if (params.metaDesc) meta._seopress_titles_desc = params.metaDesc;
      if (params.canonical) meta._seopress_robots_canonical = params.canonical;
    }
  }
  return meta;
}

interface WpRestPost {
  id: number;
  type: string;
  status: string;
  link: string;
  title?: { rendered?: string; raw?: string };
  content?: { rendered?: string; raw?: string };
  meta?: Record<string, unknown>;
}

interface WpRestMedia {
  id: number;
  source_url: string;
  alt_text: string;
  title?: { rendered?: string };
}

export async function runWordPressRestAction(
  rawInput: WpRestToolInput
): Promise<Record<string, unknown>> {
  const input = WpRestToolInputSchema.parse(rawInput);
  const origin = resolveWpSiteUrl(input.siteUrl);

  if (input.action === "resolve-url") {
    if (!input.url) {
      throw new Error("url is required for action='resolve-url'.");
    }
    const slug = extractSlugFromUrl(input.url);
    const isMediaUrl =
      /\/wp-content\/uploads\//i.test(input.url) ||
      /\.(png|jpe?g|webp|avif|gif|svg)(\?|$)/i.test(input.url);

    if (isMediaUrl) {
      const cleanName = stripThumbnailDimensions(slug).replace(/\.[^.]+$/, "");
      const media = await wpFetchJson<WpRestMedia[]>(
        `${origin}/wp-json/wp/v2/media?search=${encodeURIComponent(cleanName)}&per_page=10`
      );
      const normalizedTarget = stripThumbnailDimensions(input.url);
      const matched =
        media.find(
          (m) =>
            m.source_url === input.url ||
            m.source_url === normalizedTarget ||
            m.source_url.includes(cleanName)
        ) ?? media[0];

      if (matched) {
        return {
          action: "resolve-url",
          found: true,
          type: "attachment",
          id: matched.id,
          sourceUrl: matched.source_url,
          altText: matched.alt_text,
        };
      }
      return { action: "resolve-url", found: false, type: "not_found", id: 0 };
    }

    for (const resource of ["posts", "pages"] as const) {
      const items = await wpFetchJson<WpRestPost[]>(
        `${origin}/wp-json/wp/v2/${resource}?slug=${encodeURIComponent(slug)}&per_page=5`
      );
      if (items[0]) {
        return {
          action: "resolve-url",
          found: true,
          type: items[0].type,
          postTypeEndpoint: resource,
          id: items[0].id,
          title: items[0].title?.rendered ?? "",
          status: items[0].status,
          link: items[0].link,
        };
      }
    }

    return { action: "resolve-url", found: false, type: "not_found", id: 0 };
  }

  if (input.action === "update-seo-meta") {
    if (!input.postId) {
      throw new Error("postId is required for action='update-seo-meta'.");
    }
    const meta = buildSeoMetaPayload({
      seoPlugin: input.seoPlugin,
      seoTitle: input.seoTitle,
      metaDesc: input.metaDesc,
      canonical: input.canonical,
    });
    if (Object.keys(meta).length === 0) {
      throw new Error(
        "Provide at least one of seoTitle, metaDesc, or canonical."
      );
    }

    const updated = await wpFetchJson<WpRestPost>(
      `${origin}/wp-json/wp/v2/${input.postType}/${input.postId}`,
      {
        method: "POST",
        body: JSON.stringify({ meta }),
      }
    );

    return {
      action: "update-seo-meta",
      postId: updated.id,
      postType: input.postType,
      seoPlugin: input.seoPlugin,
      updatedFields: Object.keys(meta),
      note:
        "If WordPress ignores protected meta keys over REST API, ensure show_in_rest is enabled or install wordpress-plugin/seo-check-abilities.php.",
    };
  }

  if (input.action === "update-media-alt") {
    if (!input.attachmentId || input.altText === undefined) {
      throw new Error(
        "attachmentId and altText are required for action='update-media-alt'."
      );
    }
    const updated = await wpFetchJson<WpRestMedia>(
      `${origin}/wp-json/wp/v2/media/${input.attachmentId}`,
      {
        method: "POST",
        body: JSON.stringify({ alt_text: input.altText }),
      }
    );
    return {
      action: "update-media-alt",
      attachmentId: updated.id,
      altText: updated.alt_text,
      sourceUrl: updated.source_url,
    };
  }

  // action === "inspect-blocks"
  if (!input.postId) {
    throw new Error("postId is required for action='inspect-blocks'.");
  }
  const post = await wpFetchJson<WpRestPost>(
    `${origin}/wp-json/wp/v2/${input.postType}/${input.postId}?context=edit`
  );

  const findings: WpBlockSeoFinding[] = [];
  const rawContent = post.content?.raw ?? post.content?.rendered ?? "";
  if (rawContent) {
    findings.push(...inspectGutenbergContent(rawContent));
  }

  const elementorMeta = post.meta?._elementor_data;
  if (typeof elementorMeta === "string" && elementorMeta.trim().length > 0) {
    findings.push(...inspectElementorData(elementorMeta));
  }

  return {
    action: "inspect-blocks",
    postId: post.id,
    postType: post.type,
    title: post.title?.raw ?? post.title?.rendered ?? "",
    hasElementorData: Boolean(elementorMeta),
    totalFindings: findings.length,
    findings,
  };
}
