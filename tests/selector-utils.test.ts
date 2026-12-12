import { describe, expect, it } from "vitest";
import {
  extractIdsOrTestIds,
  extractSemanticClasses,
  sanitizeSnippet,
  toPatternSelector,
} from "../src/normalizer/selector-utils.js";

describe("selector-utils", () => {
  describe("toPatternSelector", () => {
    it("strips :nth-of-type and :nth-child indexes to group repeated components", () => {
      const raw =
        'section[data-testid="grid"] > article.product-card:nth-of-type(4) > div:nth-child(2) > img';
      expect(toPatternSelector(raw)).toBe(
        'section[data-testid="grid"] > article.product-card > div > img'
      );
    });
  });

  describe("extractSemanticClasses", () => {
    it("filters out Tailwind utilities, CSS Modules hashes, and styled-components classes", () => {
      const selector =
        "div.flex.px-4.md:grid-cols-3.sc-fHjqPf.Card_wrapper_a1b2c.product-card.hero-banner";
      expect(extractSemanticClasses(selector)).toEqual([
        "product-card",
        "hero-banner",
      ]);
    });

    it("deduplicates and caps semantic classes at 6 items", () => {
      const selector =
        "div.alpha-one.beta-two.gamma-three.delta-four.epsilon-five.zeta-six.eta-seven.alpha-one";
      const result = extractSemanticClasses(selector);
      expect(result).toHaveLength(6);
      expect(result).not.toContain("eta-seven");
    });
  });

  describe("extractIdsOrTestIds", () => {
    it("prioritizes data-testid before DOM ids and deduplicates values", () => {
      const selector =
        'main#app-root > section[data-testid="related-products"] > div#promo-box';
      expect(extractIdsOrTestIds(selector)).toEqual([
        "related-products",
        "app-root",
        "promo-box",
      ]);
    });
  });

  describe("sanitizeSnippet", () => {
    it("strips base64 data URIs and collapses inline SVG bodies", () => {
      const raw =
        '<a class="logo"><svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg><img src="data:image/png;base64,iVBORw0KGgoAAAANS"></a>';
      expect(sanitizeSnippet(raw)).toBe(
        '<a class="logo"><svg>...</svg><img src="[data-uri-omitted]"></a>'
      );
    });

    it("truncates long snippets cleanly with an ellipsis", () => {
      const longHtml = `<div class="hero">${"a".repeat(250)}</div>`;
      const result = sanitizeSnippet(longHtml, 50);
      expect(result).toBeDefined();
      expect(result!.length).toBe(50);
      expect(result!.endsWith("…")).toBe(true);
    });

    it("returns undefined when snippet is missing", () => {
      expect(sanitizeSnippet(undefined)).toBeUndefined();
    });
  });
});
