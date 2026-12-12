import type { RenderedPageSnapshot, SiteType } from "./types.js";

function extractJsonLdTypes(scripts: RenderedPageSnapshot["jsonLdScripts"]): Set<string> {
  const types = new Set<string>();
  const walk = (val: unknown) => {
    if (Array.isArray(val)) {
      val.forEach(walk);
      return;
    }
    if (!val || typeof val !== "object") return;
    const obj = val as Record<string, unknown>;
    const t = obj["@type"];
    if (typeof t === "string") types.add(t.toLowerCase());
    else if (Array.isArray(t)) {
      t.forEach((x) => typeof x === "string" && types.add(x.toLowerCase()));
    }
    if (Array.isArray(obj["@graph"])) {
      obj["@graph"].forEach(walk);
    }
  };

  for (const s of scripts) {
    if (!s.raw) continue;
    try {
      walk(JSON.parse(s.raw));
    } catch {
      // Ignore invalid JSON-LD
    }
  }
  return types;
}

/**
 * Classifies the audited page into a business/site archetype (ecommerce, saas,
 * publisher, local, or generic) so audits and AI agents tailor priorities cleanly.
 */
export function detectSiteType(rendered: RenderedPageSnapshot): SiteType {
  const schemaTypes = extractJsonLdTypes(rendered.jsonLdScripts);
  const urlLower = rendered.finalUrl.toLowerCase();

  if (
    schemaTypes.has("product") ||
    schemaTypes.has("offer") ||
    schemaTypes.has("store") ||
    rendered.agenticSignals.hasCartOrPriceSignal ||
    /\/(product|products|shop|cart|checkout|san-pham|cua-hang)\b/.test(urlLower)
  ) {
    return "ecommerce";
  }

  if (
    schemaTypes.has("localbusiness") ||
    schemaTypes.has("restaurant") ||
    schemaTypes.has("dentist") ||
    schemaTypes.has("medicalbusiness") ||
    schemaTypes.has("autorepair")
  ) {
    return "local";
  }

  if (
    schemaTypes.has("softwareapplication") ||
    schemaTypes.has("webapplication") ||
    rendered.agenticSignals.hasPricingNavSignal ||
    /\/(pricing|features|docs|integrations|changelog)\b/.test(urlLower)
  ) {
    return "saas";
  }

  if (
    schemaTypes.has("article") ||
    schemaTypes.has("newsarticle") ||
    schemaTypes.has("blogposting") ||
    rendered.landmarks.hasArticle ||
    /\/(blog|news|articles|post|posts|tin-tuc|bai-viet)\b/.test(urlLower)
  ) {
    return "publisher";
  }

  return "generic";
}
