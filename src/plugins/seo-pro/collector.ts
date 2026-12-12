import type { Page } from "puppeteer";
import type { RenderedPageSnapshot } from "./types.js";

/**
 * Single-pass DOM snapshot collector running on the isolated Puppeteer page.
 * Measures Canvas 2D pixel widths, heading hierarchy, JSON-LD, Open Graph,
 * E-E-A-T / citability signals, and WebMCP / business-type signals in one evaluate() call.
 */
export async function collectRenderedPageSnapshot(
  page: Page
): Promise<RenderedPageSnapshot> {
  return page.evaluate((): RenderedPageSnapshot => {
    const clean = (s: string | null | undefined): string | null => {
      if (!s) return null;
      const trimmed = s.replace(/\s+/g, " ").trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const measurePx = (text: string | null, font: string): number => {
      if (!text) return 0;
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.font = font;
          return Math.round(ctx.measureText(text).width);
        }
      } catch {
        // Fallback below
      }
      return Math.round(text.length * (font.includes("20px") ? 9.6 : 6.8));
    };

    const buildSelector = (el: Element): string => {
      const parts: string[] = [];
      let cur: Element | null = el;
      while (cur && cur.nodeType === 1 && parts.length < 5) {
        let seg = cur.tagName.toLowerCase();
        const testId = cur.getAttribute("data-testid");
        if (testId) {
          parts.unshift(`${seg}[data-testid="${testId}"]`);
          break;
        }
        if (cur.id) {
          parts.unshift(`${seg}#${cur.id}`);
          break;
        }
        const cls = Array.from(cur.classList).slice(0, 3).join(".");
        if (cls) seg += `.${cls}`;
        const parentEl: Element | null = cur.parentElement;
        if (parentEl) {
          const sameTagSiblings = Array.from(parentEl.children).filter(
            (c) => c.tagName === cur!.tagName
          );
          if (sameTagSiblings.length > 1) {
            const idx = sameTagSiblings.indexOf(cur) + 1;
            seg += `:nth-of-type(${idx})`;
          }
        }
        parts.unshift(seg);
        cur = parentEl;
      }
      return parts.join(" > ");
    };

    const title = clean(document.title);
    const metaDescEl = document.querySelector('meta[name="description" i]');
    const metaDescription = clean(metaDescEl?.getAttribute("content"));
    const canonicalEl = document.querySelector('link[rel="canonical" i]');
    const canonical = clean(canonicalEl?.getAttribute("href"));

    const headings = Array.from(
      document.querySelectorAll("h1, h2, h3, h4, h5, h6")
    ).map((el) => ({
      level: Number(el.tagName.slice(1)),
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 140),
      selector: buildSelector(el),
      snippet: el.outerHTML.slice(0, 220),
    }));

    const h1Text =
      headings.find((h) => h.level === 1 && h.text.length > 0)?.text ?? null;

    const jsonLdScripts = Array.from(
      document.querySelectorAll('script[type="application/ld+json" i]')
    ).map((el, idx) => ({
      selector: el.id
        ? `script#${el.id}[type="application/ld+json"]`
        : `script[type="application/ld+json"]:nth-of-type(${idx + 1})`,
      raw: (el.textContent ?? "").trim(),
    }));

    const openGraph: Record<string, string> = {};
    document
      .querySelectorAll('meta[property^="og:" i], meta[name^="twitter:" i]')
      .forEach((el) => {
        const key = (
          el.getAttribute("property") ??
          el.getAttribute("name") ??
          ""
        )
          .trim()
          .toLowerCase();
        const content = (el.getAttribute("content") ?? "").trim();
        if (key && content) {
          openGraph[key] = content;
        }
      });

    const origin = window.location.origin;
    const internalLinks = new Set<string>();
    const trustLinks = new Set<string>();
    let hasPricingNavSignal = false;

    document.querySelectorAll("a[href]").forEach((a) => {
      const href = a.getAttribute("href")?.trim();
      const linkText = (a.textContent ?? "").trim().toLowerCase();
      if (!href || href.startsWith("#") || href.startsWith("javascript:")) return;
      const lowerHref = href.toLowerCase();

      if (/(about|gioi-thieu)/.test(lowerHref) || /^(about|giới thiệu)/.test(linkText)) {
        trustLinks.add("about");
      }
      if (/(contact|lien-he)/.test(lowerHref) || /^(contact|liên hệ)/.test(linkText)) {
        trustLinks.add("contact");
      }
      if (/(privacy|chinh-sach-bao-mat)/.test(lowerHref) || /privacy|bảo mật/.test(linkText)) {
        trustLinks.add("privacy");
      }
      if (/(terms|dieu-khoan)/.test(lowerHref) || /terms|điều khoản/.test(linkText)) {
        trustLinks.add("terms");
      }
      if (/(pricing|bang-gia|plans)/.test(lowerHref) || /^(pricing|bảng giá)/.test(linkText)) {
        hasPricingNavSignal = true;
      }

      try {
        const resolved = new URL(href, window.location.href);
        if (resolved.origin === origin) {
          internalLinks.add(resolved.pathname + resolved.search);
        }
      } catch {
        // Ignore invalid href
      }
    });

    const mainEl =
      document.querySelector("main") ??
      document.querySelector("article") ??
      document.body;
    const mainText = (mainEl?.innerText ?? mainEl?.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const wordCount = mainText ? mainText.split(/\s+/).filter(Boolean).length : 0;

    // E-E-A-T & Citability heuristics
    const hasAuthorSignal = Boolean(
      document.querySelector(
        'meta[name="author" i], [rel="author"], [itemprop="author"], .author, .byline, [class*="author"]'
      )
    );
    const hasDateSignal = Boolean(
      document.querySelector(
        'time[datetime], meta[property="article:published_time" i], meta[property="article:modified_time" i], [itemprop="datePublished"], [itemprop="dateModified"]'
      )
    );
    const listOrTableCount = (mainEl ?? document.body).querySelectorAll(
      "ul, ol, table, dl"
    ).length;

    let conciseAnswerParagraphs = 0;
    (mainEl ?? document.body).querySelectorAll("p").forEach((p) => {
      const words = (p.textContent ?? "").trim().split(/\s+/).filter(Boolean).length;
      if (words >= 25 && words <= 120) {
        conciseAnswerParagraphs += 1;
      }
    });

    // Agentic & Business-type signals
    const webMcpToolsCount = document.querySelectorAll("[toolname]").length;
    const formsCount = document.querySelectorAll("form").length;
    const hasCartOrPriceSignal = Boolean(
      document.querySelector(
        '[class*="add-to-cart" i], [id*="cart" i], [data-testid*="cart" i], [itemprop="price"], .woocommerce, .shopify-section'
      )
    );

    // Media & Asset optimization signals (CLS dimensions, above-the-fold lazy, >200KB legacy formats)
    const resourceSizeMap = new Map<string, number>();
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).forEach(
      (r) => {
        if (r.name && r.transferSize > 0) {
          resourceSizeMap.set(r.name, r.transferSize);
        }
      }
    );

    const mediaAssets = Array.from(document.querySelectorAll("img"))
      .slice(0, 60)
      .map((img) => {
        const rect = img.getBoundingClientRect();
        const src = img.currentSrc || img.getAttribute("src") || "";
        const style = window.getComputedStyle(img);
        const visible =
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 1 &&
          rect.height > 1;
        const isAboveFold =
          visible && rect.top < window.innerHeight && rect.bottom > 0;
        const hasWidthAttr =
          img.hasAttribute("width") || Boolean(img.style.aspectRatio);
        const hasHeightAttr =
          img.hasAttribute("height") || Boolean(img.style.aspectRatio);
        return {
          selector: buildSelector(img),
          snippet: img.outerHTML.slice(0, 220),
          src,
          hasWidthAttr,
          hasHeightAttr,
          loadingAttr: img.getAttribute("loading"),
          isAboveFold,
          naturalWidth: img.naturalWidth || 0,
          naturalHeight: img.naturalHeight || 0,
          transferSizeBytes: src ? resourceSizeMap.get(src) ?? 0 : 0,
        };
      });

    return {
      finalUrl: window.location.href,
      title,
      titlePxWidth: measurePx(title, "20px Arial"),
      metaDescription,
      metaDescriptionPxWidth: measurePx(metaDescription, "14px Arial"),
      canonical,
      h1Text,
      headings,
      jsonLdScripts,
      openGraph,
      internalLinksCount: internalLinks.size,
      mainTextLength: mainText.length,
      wordCount,
      htmlLength: document.documentElement.outerHTML.length,
      landmarks: {
        hasMain: Boolean(document.querySelector("main, [role='main']")),
        hasArticle: Boolean(document.querySelector("article")),
        hasHeader: Boolean(document.querySelector("header, [role='banner']")),
        hasNav: Boolean(document.querySelector("nav, [role='navigation']")),
      },
      eeatSignals: {
        hasAuthorSignal,
        hasDateSignal,
        trustLinksFound: Array.from(trustLinks),
        listOrTableCount,
        conciseAnswerParagraphs,
      },
      agenticSignals: {
        webMcpToolsCount,
        formsCount,
        hasCartOrPriceSignal,
        hasPricingNavSignal,
      },
      mediaAssets,
    };
  });
}
