import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getDefaultDataDir } from "../lighthouse/store.js";
import type { LiveSerpQueryOptions, SerpQueryResponse } from "./types.js";

interface RankQuotaLedger {
  date: string;
  countsByProvider: Record<string, number>;
}

function utcDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getRankCacheDir(baseDir?: string): string {
  return path.join(baseDir ?? getDefaultDataDir(), "rank-cache");
}

function buildSerpCacheKey(
  provider: string,
  opts: LiveSerpQueryOptions
): string {
  const payload = JSON.stringify({
    provider,
    keyword: opts.keyword.trim().toLowerCase(),
    country: opts.country.toLowerCase(),
    lang: opts.lang.toLowerCase(),
    location: (opts.location ?? "").trim().toLowerCase(),
    device: opts.device,
    depth: opts.depth,
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

export async function readDailySerpCache(
  provider: string,
  opts: LiveSerpQueryOptions,
  baseDir?: string
): Promise<SerpQueryResponse | null> {
  const dayDir = path.join(getRankCacheDir(baseDir), utcDateStamp());
  const file = path.join(dayDir, `${buildSerpCacheKey(provider, opts)}.json`);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const parsed = JSON.parse(raw) as SerpQueryResponse;
    return { ...parsed, fromCache: true };
  } catch {
    return null;
  }
}

export async function writeDailySerpCache(
  provider: string,
  opts: LiveSerpQueryOptions,
  response: SerpQueryResponse,
  baseDir?: string
): Promise<void> {
  const dayDir = path.join(getRankCacheDir(baseDir), utcDateStamp());
  await fs.mkdir(dayDir, { recursive: true });
  const file = path.join(dayDir, `${buildSerpCacheKey(provider, opts)}.json`);
  await fs.writeFile(
    file,
    JSON.stringify({ ...response, fromCache: false }),
    "utf-8"
  );
}

async function loadRankLedger(
  baseDir?: string
): Promise<{ ledger: RankQuotaLedger; ledgerPath: string }> {
  const dir = getRankCacheDir(baseDir);
  const date = utcDateStamp();
  const ledgerPath = path.join(dir, `quota-${date}.json`);
  try {
    const raw = await fs.readFile(ledgerPath, "utf-8");
    const parsed = JSON.parse(raw) as RankQuotaLedger;
    if (parsed.date === date && parsed.countsByProvider) {
      return { ledger: parsed, ledgerPath };
    }
  } catch {
    // Initialize fresh ledger for today
  }
  return { ledger: { date, countsByProvider: {} }, ledgerPath };
}

export async function recordRankProviderCredit(
  provider: string,
  credits = 1,
  baseDir?: string
): Promise<number> {
  const { ledger, ledgerPath } = await loadRankLedger(baseDir);
  await fs.mkdir(path.dirname(ledgerPath), { recursive: true });
  const next = (ledger.countsByProvider[provider] ?? 0) + credits;
  ledger.countsByProvider[provider] = next;
  await fs.writeFile(ledgerPath, JSON.stringify(ledger, null, 2), "utf-8");
  return next;
}

export async function getRankProviderCreditsUsedToday(
  provider: string,
  baseDir?: string
): Promise<number> {
  const { ledger } = await loadRankLedger(baseDir);
  return ledger.countsByProvider[provider] ?? 0;
}
