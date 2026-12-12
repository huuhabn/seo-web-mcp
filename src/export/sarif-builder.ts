import crypto from "node:crypto";
import type { ExportableAuditData, Severity } from "./extract-issues.js";
import { PACKAGE_VERSION } from "../utils/version.js";

type SarifLevel = "error" | "warning" | "note";

interface SarifReportingDescriptor {
  id: string;
  name: string;
  shortDescription: { text: string };
  fullDescription: { text: string };
  help: { text: string; markdown: string };
  defaultConfiguration: { level: SarifLevel };
  properties: {
    tags: string[];
    precision: "high" | "medium";
    "seo-weight": number;
  };
}

interface SarifResult {
  ruleId: string;
  level: SarifLevel;
  message: { text: string };
  locations: Array<{
    physicalLocation: {
      artifactLocation: { uri: string };
      region?: { startLine: number };
    };
    logicalLocations: Array<{
      name: string;
      fullyQualifiedName: string;
      kind: string;
    }>;
  }>;
  partialFingerprints: {
    primaryLocationLineHash: string;
  };
  properties: Record<string, unknown>;
}

export interface SarifLog {
  $schema: string;
  version: "2.1.0";
  runs: Array<{
    tool: {
      driver: {
        name: string;
        version: string;
        informationUri: string;
        rules: SarifReportingDescriptor[];
      };
    };
    invocations: Array<{
      executionSuccessful: boolean;
      endTimeUtc: string;
    }>;
    results: SarifResult[];
  }>;
}

function mapSeverityToSarifLevel(severity: Severity): SarifLevel {
  switch (severity) {
    case "critical":
      return "error";
    case "warning":
      return "warning";
    case "info":
      return "note";
  }
}

function toPascalIdentifier(id: string): string {
  return id
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

function resolveSafeArtifactUri(pageUrl: string, sourceFile?: string): string {
  if (sourceFile) {
    const cleaned = sourceFile
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .replace(/\.\.\//g, "");
    if (cleaned.length > 0) return cleaned;
  }

  try {
    const { pathname } = new URL(pageUrl);
    const slug = pathname.replace(/^\/+|\/+$/g, "");
    return slug ? `routes/${slug}.html` : "index.html";
  } catch {
    return "index.html";
  }
}

function makeFingerprint(ruleId: string, url: string, selector: string): string {
  return crypto
    .createHash("sha256")
    .update(`${ruleId}::${url}::${selector}`)
    .digest("hex")
    .slice(0, 32);
}

export function buildSarifReport(
  data: ExportableAuditData,
  options: {
    toolVersion?: string;
    sourceFile?: string;
  } = {}
): { sarif: SarifLog; rulesCount: number; resultsCount: number } {
  const artifactUri = resolveSafeArtifactUri(data.url, options.sourceFile);
  const rules: SarifReportingDescriptor[] = [];
  const results: SarifResult[] = [];

  for (const issue of data.issues) {
    const level = mapSeverityToSarifLevel(issue.severity);

    rules.push({
      id: issue.issueId,
      name: toPascalIdentifier(issue.issueId),
      shortDescription: { text: issue.title },
      fullDescription: { text: issue.description },
      help: {
        text: `${issue.title}. ${issue.description}`,
        markdown: `### ${issue.title}\n\n${issue.description}\n\n- **Category:** \`${issue.category}\`\n- **Weight:** ${issue.weight}/10`,
      },
      defaultConfiguration: { level },
      properties: {
        tags: ["seo", issue.category],
        precision: "high",
        "seo-weight": issue.weight,
      },
    });

    const targets =
      issue.groups.length > 0
        ? issue.groups
        : [
            {
              patternSelector: "document",
              count: issue.affectedCount,
              semanticClasses: [],
            },
          ];

    for (const group of targets) {
      const countSuffix =
        group.count > 1 ? ` (${group.count} matching elements)` : "";
      const classHint =
        group.semanticClasses.length > 0
          ? ` [classes: ${group.semanticClasses.join(", ")}]`
          : "";
      const snippetLine = group.sampleSnippet
        ? `\nSnippet: ${group.sampleSnippet}`
        : "";

      results.push({
        ruleId: issue.issueId,
        level,
        message: {
          text: `${issue.title}${countSuffix} on ${data.url} at \`${group.patternSelector}\`${classHint}.${snippetLine}`,
        },
        locations: [
          {
            physicalLocation: {
              artifactLocation: { uri: artifactUri },
              region: { startLine: 1 },
            },
            logicalLocations: [
              {
                name: group.patternSelector,
                fullyQualifiedName: `${data.url} :: ${group.patternSelector}`,
                kind: group.patternSelector === "document" ? "page" : "element",
              },
            ],
          },
        ],
        partialFingerprints: {
          primaryLocationLineHash: makeFingerprint(
            issue.issueId,
            data.url,
            group.patternSelector
          ),
        },
        properties: {
          url: data.url,
          category: issue.category,
          affectedCount: group.count,
          ...(group.semanticClasses.length > 0
            ? { semanticClasses: group.semanticClasses }
            : {}),
          ...(group.sampleSnippet ? { snippet: group.sampleSnippet } : {}),
        },
      });
    }
  }

  const sarif: SarifLog = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "seo-web-mcp",
            version: options.toolVersion ?? PACKAGE_VERSION,
            informationUri: "https://github.com/seo-web-mcp",
            rules,
          },
        },
        invocations: [
          {
            executionSuccessful: true,
            endTimeUtc: data.fetchTime,
          },
        ],
        results,
      },
    ],
  };

  return {
    sarif,
    rulesCount: rules.length,
    resultsCount: results.length,
  };
}
