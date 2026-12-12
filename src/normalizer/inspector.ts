import { loadAuditLhr } from "../lighthouse/store.js";
import type {
  SchemaEvidenceItem,
  SsrDiffEvidenceItem,
} from "../plugins/seo-pro/types.js";
import {
  InspectIssueInputSchema,
  InspectIssueOutputSchema,
  type InspectIssueInput,
  type InspectIssueOutput,
} from "../schemas/audit.schema.js";
import {
  extractIdsOrTestIds,
  extractSemanticClasses,
  sanitizeSnippet,
  toPatternSelector,
} from "./selector-utils.js";

interface RawNodeDetail {
  selector?: string;
  snippet?: string;
  nodeLabel?: string;
}

export async function inspectSeoIssue(
  rawInput: InspectIssueInput,
  baseDir?: string
): Promise<InspectIssueOutput> {
  const input = InspectIssueInputSchema.parse(rawInput);
  const lhr = await loadAuditLhr(input.auditId, baseDir);
  const audit = lhr.audits[input.issueId];

  if (!audit) {
    throw new Error(
      `Issue "${input.issueId}" not found in audit "${input.auditId}".`
    );
  }

  const detailsObj = audit.details as
    | { seoEvidenceType?: string; items?: unknown[] }
    | undefined;
  const rawItems = Array.isArray(detailsObj?.items) ? detailsObj.items : [];

  // Branch 1: SSR vs CSR Diff evidence
  if (detailsObj?.seoEvidenceType === "ssr-diff") {
    const start = (input.page - 1) * input.pageSize;
    const items = (rawItems as SsrDiffEvidenceItem[]).slice(
      start,
      start + input.pageSize
    );
    return InspectIssueOutputSchema.parse({
      auditId: input.auditId,
      issueId: input.issueId,
      evidenceType: "ssr-diff",
      totalItems: rawItems.length,
      items,
    });
  }

  // Branch 2: Schema.org Rich Results validation evidence
  if (detailsObj?.seoEvidenceType === "schema") {
    const start = (input.page - 1) * input.pageSize;
    const items = (rawItems as SchemaEvidenceItem[])
      .slice(start, start + input.pageSize)
      .map((item) => ({
        ...item,
        excerpt: item.excerpt.slice(0, 240),
      }));
    return InspectIssueOutputSchema.parse({
      auditId: input.auditId,
      issueId: input.issueId,
      evidenceType: "schema",
      totalItems: rawItems.length,
      items,
    });
  }

  // Branch 3: Standard DOM node grouping & pagination
  const domItems = rawItems as Array<Record<string, unknown>>;
  const groupMap = new Map<
    string,
    {
      patternSelector: string;
      count: number;
      nearestIdsOrTestIds: Set<string>;
      semanticClasses: Set<string>;
      samples: Array<{
        selector: string;
        snippet?: string;
        contextText?: string;
        actual: Record<string, unknown>;
        expected: Record<string, unknown>;
      }>;
    }
  >();

  for (const item of domItems) {
    const node = (item.node ?? item) as RawNodeDetail;
    const selector =
      typeof node.selector === "string" && node.selector.length > 0
        ? node.selector
        : "document";
    const groupKey = input.groupByPattern
      ? toPatternSelector(selector)
      : `${selector}::${groupMap.size}`;

    let group = groupMap.get(groupKey);
    if (!group) {
      group = {
        patternSelector: toPatternSelector(selector),
        count: 0,
        nearestIdsOrTestIds: new Set(),
        semanticClasses: new Set(),
        samples: [],
      };
      groupMap.set(groupKey, group);
    }

    group.count += 1;
    extractIdsOrTestIds(selector).forEach((id) =>
      group!.nearestIdsOrTestIds.add(id)
    );
    extractSemanticClasses(selector).forEach((cls) =>
      group!.semanticClasses.add(cls)
    );

    if (group.samples.length < 2) {
      group.samples.push({
        selector,
        snippet: input.includeSnippet
          ? sanitizeSnippet(node.snippet)
          : undefined,
        contextText:
          typeof node.nodeLabel === "string"
            ? node.nodeLabel.slice(0, 100)
            : undefined,
        actual: {
          href: item.href ?? undefined,
          text: item.text ?? undefined,
        },
        expected: { rule: audit.title },
      });
    }
  }

  const allGroups = Array.from(groupMap.values()).sort(
    (a, b) => b.count - a.count
  );
  const start = (input.page - 1) * input.pageSize;
  const pageGroups = allGroups.slice(start, start + input.pageSize);

  const output: InspectIssueOutput = {
    auditId: input.auditId,
    issueId: input.issueId,
    evidenceType: "dom",
    totalItems: domItems.length,
    page: input.page,
    pageSize: input.pageSize,
    hasMore: start + input.pageSize < allGroups.length,
    groups: pageGroups.map((g) => ({
      patternSelector: g.patternSelector,
      count: g.count,
      codeHints: {
        ...(g.nearestIdsOrTestIds.size > 0
          ? { nearestIdsOrTestIds: Array.from(g.nearestIdsOrTestIds) }
          : {}),
        ...(g.semanticClasses.size > 0
          ? { semanticClasses: Array.from(g.semanticClasses) }
          : {}),
      },
      samples: g.samples,
    })),
  };

  return InspectIssueOutputSchema.parse(output);
}
