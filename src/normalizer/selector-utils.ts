const UTILITY_CLASS_PATTERNS = [
  /^(hover|focus|active|disabled|sm|md|lg|xl|2xl|dark):/,
  /^(p|m|px|py|pt|pb|pl|pr|mx|my|mt|mb|ml|mr|w|h|min-w|max-w|gap|space|text|bg|border|rounded|flex|grid|col|row|items|justify|self|top|left|right|bottom|inset|z|opacity|shadow|transition|duration)(?:-|$)/,
  /^(css|sc|tw)-[a-zA-Z0-9_-]{5,}$/,
  /_[a-zA-Z0-9]{5,}$/,
];

export function toPatternSelector(selector: string): string {
  return selector
    .replace(/:nth-(of-type|child)\(\d+\)/g, "")
    .replace(/\s+>\s+/g, " > ")
    .trim();
}

export function extractSemanticClasses(selector: string): string[] {
  const matches = selector.match(/\.[a-zA-Z_-][a-zA-Z0-9_-]*/g) ?? [];
  const unique = new Set<string>();

  for (const raw of matches) {
    const cls = raw.slice(1);
    const isUtility = UTILITY_CLASS_PATTERNS.some((re) => re.test(cls));
    if (!isUtility && cls.length >= 3) {
      unique.add(cls);
    }
  }
  return Array.from(unique).slice(0, 6);
}

export function extractIdsOrTestIds(selector: string): string[] {
  const ids = (selector.match(/#[a-zA-Z_-][a-zA-Z0-9_-]*/g) ?? []).map((s) =>
    s.slice(1)
  );
  const testIds = Array.from(
    selector.matchAll(/data-testid=["']([^"']+)["']/g),
    (m) => m[1]
  );
  return Array.from(new Set([...testIds, ...ids])).slice(0, 4);
}

export function sanitizeSnippet(
  snippet?: string,
  maxLen = 160
): string | undefined {
  if (!snippet) return undefined;
  const cleaned = snippet
    .replace(/data:[^"'\s>]+/gi, "[data-uri-omitted]")
    .replace(/<svg[\s\S]*?<\/svg>/gi, "<svg>...</svg>")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}
