import fs from "node:fs/promises";

export interface GscCsvEntry {
  url: string;
  lastCrawled?: string;
  reason?: string;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses CSV files exported directly from Google Search Console Web UI
 * ("Pages aren't indexed" Table.csv or "Enhancements / Invalid items" Table.csv).
 */
export function parseGscExportCsv(csvText: string): GscCsvEntry[] {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const headerCells = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const urlCol = headerCells.findIndex(
    (h) => h === "url" || h === "page" || h === "top pages" || h.includes("url")
  );
  const dateCol = headerCells.findIndex(
    (h) => h.includes("crawl") || h.includes("date")
  );
  const reasonCol = headerCells.findIndex(
    (h) => h.includes("reason") || h.includes("status") || h.includes("issue")
  );

  const startRow = urlCol !== -1 ? 1 : 0;
  const effectiveUrlCol = urlCol !== -1 ? urlCol : 0;

  const seen = new Set<string>();
  const entries: GscCsvEntry[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const row = splitCsvLine(lines[i]);
    const rawUrl = (row[effectiveUrlCol] ?? "").trim();
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) continue;
    if (seen.has(rawUrl)) continue;
    seen.add(rawUrl);

    entries.push({
      url: rawUrl,
      ...(dateCol !== -1 && row[dateCol] ? { lastCrawled: row[dateCol] } : {}),
      ...(reasonCol !== -1 && row[reasonCol] ? { reason: row[reasonCol] } : {}),
    });
  }

  return entries;
}

export async function loadGscExportCsvFile(
  filePath: string
): Promise<GscCsvEntry[]> {
  const raw = await fs.readFile(filePath, "utf-8");
  return parseGscExportCsv(raw);
}
