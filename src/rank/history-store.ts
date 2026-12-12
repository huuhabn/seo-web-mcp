import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { getDefaultDataDir } from "../lighthouse/store.js";
import type { RankSnapshotRecord } from "./types.js";

export function normalizeDomainKey(rawDomain: string): string {
  const trimmed = rawDomain.trim().toLowerCase();
  const stripped = trimmed
    .replace(/^sc-domain:/, "")
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0] ?? trimmed;
  return stripped.replace(/[^a-z0-9.-]+/g, "_") || "unknown";
}

export function getDefaultRankHistoryDir(
  baseDir?: string,
  cwd = process.cwd()
): string {
  if (baseDir && baseDir.trim().length > 0) {
    return path.join(path.resolve(baseDir), "rank-history");
  }
  const isRoot = path.resolve(cwd) === path.parse(cwd).root;
  if (!isRoot) {
    try {
      fsSync.accessSync(cwd, fsSync.constants.W_OK);
      return path.join(cwd, ".seo-check", "rank-history");
    } catch {
      // Fallback to getDefaultDataDir() when cwd is read-only
    }
  }
  return path.join(getDefaultDataDir(), "rank-history");
}

export function getRankHistoryFilePath(
  domain: string,
  baseDir?: string
): string {
  const dir = getDefaultRankHistoryDir(baseDir);
  return path.join(dir, `${normalizeDomainKey(domain)}.jsonl`);
}

export async function appendRankSnapshot(
  snapshot: RankSnapshotRecord,
  baseDir?: string
): Promise<string> {
  const filePath = getRankHistoryFilePath(snapshot.domain, baseDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.appendFile(filePath, `${JSON.stringify(snapshot)}\n`, "utf-8");
  return filePath;
}

export async function loadRankHistory(
  domain: string,
  days = 28,
  baseDir?: string
): Promise<RankSnapshotRecord[]> {
  const filePath = getRankHistoryFilePath(domain, baseDir);
  let raw: string;
  try {
    raw = await fs.readFile(filePath, "utf-8");
  } catch {
    return [];
  }

  const cutoffMs = Date.now() - days * 86_400_000;
  const records: RankSnapshotRecord[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as RankSnapshotRecord;
      const ts = Date.parse(parsed.timestamp);
      if (Number.isFinite(ts) && ts >= cutoffMs) {
        records.push(parsed);
      }
    } catch {
      // Skip corrupted JSONL line
    }
  }

  return records.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

export function getLatestPreviousPositions(
  history: RankSnapshotRecord[]
): Map<string, number> {
  const map = new Map<string, number>();
  if (history.length === 0) return map;
  const latest = history[history.length - 1]!;
  for (const item of latest.results) {
    const pos = item.liveSerpPosition ?? item.gscAvgPosition;
    if (pos !== null && pos !== undefined) {
      map.set(item.keyword.trim().toLowerCase(), pos);
    }
  }
  return map;
}
