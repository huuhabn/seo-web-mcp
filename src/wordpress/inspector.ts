export interface WpBlockSeoFinding {
  builder: "gutenberg" | "elementor" | "classic-html";
  location: string;
  widgetOrBlock: string;
  issue: "missing_alt" | "duplicate_h1" | "skipped_heading_level" | "empty_heading";
  detail: string;
}

interface ElementorNode {
  id?: string;
  elType?: string;
  widgetType?: string;
  settings?: Record<string, unknown>;
  elements?: ElementorNode[];
}

function inspectHtmlFragment(
  html: string,
  builder: "gutenberg" | "elementor" | "classic-html",
  location: string,
  widgetOrBlock: string,
  state: { h1Count: number; prevHeadingLevel: number },
  findings: WpBlockSeoFinding[]
): void {
  // Check <img> tags missing alt or empty alt=""
  const imgRegex = /<img\b([^>]*)>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(html)) !== null) {
    const attrs = imgMatch[1] ?? "";
    const altMatch = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const altVal = altMatch ? (altMatch[1] ?? altMatch[2] ?? "").trim() : null;
    if (altVal === null || altVal.length === 0) {
      const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const src = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? "") : "(inline img)";
      findings.push({
        builder,
        location,
        widgetOrBlock,
        issue: "missing_alt",
        detail: `Image missing descriptive alt text: ${src.slice(0, 120)}`,
      });
    }
  }

  // Check heading tags H1-H6
  const headingRegex = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let hMatch: RegExpExecArray | null;
  while ((hMatch = headingRegex.exec(html)) !== null) {
    const level = Number(hMatch[1]);
    const text = (hMatch[2] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!text) {
      findings.push({
        builder,
        location,
        widgetOrBlock,
        issue: "empty_heading",
        detail: `Empty <h${level}> tag detected.`,
      });
    }
    if (level === 1) {
      state.h1Count += 1;
      if (state.h1Count > 1) {
        findings.push({
          builder,
          location,
          widgetOrBlock,
          issue: "duplicate_h1",
          detail: `Duplicate <h1> inside content: "${text.slice(0, 80)}" (demote to <h2>).`,
        });
      }
    }
    if (state.prevHeadingLevel > 0 && level > state.prevHeadingLevel + 1) {
      findings.push({
        builder,
        location,
        widgetOrBlock,
        issue: "skipped_heading_level",
        detail: `Heading jumps from <h${state.prevHeadingLevel}> to <h${level}>: "${text.slice(0, 80)}".`,
      });
    }
    state.prevHeadingLevel = level;
  }
}

/**
 * Inspects Elementor JSON (_elementor_data) recursively for missing image alt text
 * and heading hierarchy defects (duplicate H1 or skipped heading levels).
 */
export function inspectElementorData(
  rawElementorData: string | ElementorNode[]
): WpBlockSeoFinding[] {
  let tree: ElementorNode[];
  if (typeof rawElementorData === "string") {
    try {
      const parsed = JSON.parse(rawElementorData);
      if (!Array.isArray(parsed)) return [];
      tree = parsed as ElementorNode[];
    } catch {
      return [];
    }
  } else {
    tree = rawElementorData;
  }

  const findings: WpBlockSeoFinding[] = [];
  // Assume the WordPress theme renders the post title as the page's primary H1
  const state = { h1Count: 1, prevHeadingLevel: 1 };

  const walk = (nodes: ElementorNode[], pathPrefix: string) => {
    nodes.forEach((node, idx) => {
      const nodeId = node.id ? `#${node.id}` : `[${idx}]`;
      const loc = pathPrefix ? `${pathPrefix} > ${nodeId}` : nodeId;
      const widget = node.widgetType ?? node.elType ?? "unknown";
      const settings = node.settings ?? {};

      if (widget === "heading") {
        const tag = String(settings.header_size ?? "h2").toLowerCase();
        const titleText = String(settings.title ?? "").replace(/<[^>]+>/g, " ").trim();
        const levelMatch = tag.match(/^h([1-6])$/);
        if (levelMatch) {
          const level = Number(levelMatch[1]);
          if (!titleText) {
            findings.push({
              builder: "elementor",
              location: loc,
              widgetOrBlock: "heading",
              issue: "empty_heading",
              detail: `Empty Elementor heading widget (<${tag}>).`,
            });
          }
          if (level === 1) {
            state.h1Count += 1;
            findings.push({
              builder: "elementor",
              location: loc,
              widgetOrBlock: "heading",
              issue: "duplicate_h1",
              detail: `Elementor heading widget uses <h1> ("${titleText.slice(0, 80)}"); change header_size to h2.`,
            });
          } else if (state.prevHeadingLevel > 0 && level > state.prevHeadingLevel + 1) {
            findings.push({
              builder: "elementor",
              location: loc,
              widgetOrBlock: "heading",
              issue: "skipped_heading_level",
              detail: `Heading level skips from H${state.prevHeadingLevel} to H${level}: "${titleText.slice(0, 80)}".`,
            });
          }
          state.prevHeadingLevel = level;
        }
      } else if (widget === "image" || widget === "image-box") {
        const imgObj = settings.image as
          | { url?: string; alt?: string; id?: number }
          | undefined;
        const alt = String(imgObj?.alt ?? settings.image_alt ?? "").trim();
        if (imgObj?.url && !alt) {
          findings.push({
            builder: "elementor",
            location: loc,
            widgetOrBlock: widget,
            issue: "missing_alt",
            detail: `Elementor ${widget} widget missing alt text (image: ${imgObj.url.slice(0, 120)}, id: ${imgObj.id ?? "n/a"}).`,
          });
        }
      } else if (widget === "text-editor" && typeof settings.editor === "string") {
        inspectHtmlFragment(
          settings.editor,
          "elementor",
          loc,
          "text-editor",
          state,
          findings
        );
      }

      if (Array.isArray(node.elements) && node.elements.length > 0) {
        walk(node.elements, loc);
      }
    });
  };

  walk(tree, "elementor");
  return findings;
}

/**
 * Inspects Gutenberg block markup (<!-- wp:core/... -->) or classic HTML post_content
 * for missing image alt text and heading hierarchy defects.
 */
export function inspectGutenbergContent(rawContent: string): WpBlockSeoFinding[] {
  const findings: WpBlockSeoFinding[] = [];
  const state = { h1Count: 1, prevHeadingLevel: 1 };

  const blockRegex =
    /<!--\s*wp:([a-z0-9/-]+)(?:\s+(\{[\s\S]*?\}))?\s*-->([\s\S]*?)<!--\s*\/wp:\1\s*-->/gi;
  let match: RegExpExecArray | null;
  let blockIdx = 0;

  while ((match = blockRegex.exec(rawContent)) !== null) {
    blockIdx += 1;
    const blockName = match[1] ?? "unknown";
    const innerHtml = match[3] ?? "";
    inspectHtmlFragment(
      innerHtml,
      "gutenberg",
      `block[${blockIdx}] (${blockName})`,
      blockName,
      state,
      findings
    );
  }

  // Fallback for Classic Editor posts without Gutenberg comment delimiters
  if (blockIdx === 0 && rawContent.trim().length > 0) {
    inspectHtmlFragment(
      rawContent,
      "classic-html",
      "post_content",
      "classic-html",
      state,
      findings
    );
  }

  return findings;
}
