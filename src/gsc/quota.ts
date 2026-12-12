import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getDefaultDataDir } from "../lighthouse/store.js";
import type { GscUrlInspectionItem } from "../schemas/gsc.schema.js";

export const GSC_DAILY_INSPECTION_LIMIT = 2_000;
export const GSC_MINUTE_INSPECTION_LIMIT = 600;

interface QuotaLedger {
  date: string;
  countsBySite: Record<string, number>;
}

const minuteWindowTimestamps = new Map<string, number[]>();

function utcDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function getGscCacheDir(baseDir?: string): string {
  return path.join(baseDir ?? getDefaultDataDir(), "gsc-cache");
}

function urlCacheKey(siteUrl: string, url: string): string {
  return crypto
    .createHash("sha256")
    .update(`${siteUrl}::${url}`)
    .digest("hex")
    .slice(0, 24);
}

export async function readDailyGscCache(
  siteUrl: string,
  url: string,
  baseDir?: string
): Promise<GscUrlInspectionItem | null> {
  const dayDir = path.join(getGscCacheDir(baseDir), utcDateStamp());
  const file = path.join(dayDir, `${urlCacheKey(siteUrl, url)}.json`);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const parsed = JSON.parse(raw) as GscUrlInspectionItem;
    return { ...parsed, fromCache: true };
  } catch {
    return null;
  }
}

export async function writeDailyGscCache(
  siteUrl: string,
  item: GscUrlInspectionItem,
  baseDir?: string
): Promise<void> {
  const dayDir = path.join(getGscCacheDir(baseDir), utcDateStamp());
  await fs.mkdir(dayDir, { recursive: true });
  const file = path.join(dayDir, `${urlCacheKey(siteUrl, item.url)}.json`);
  await fs.writeFile(file, JSON.stringify(item), "utf-8");
}

async function loadLedger(baseDir?: string): Promise<{ ledger: QuotaLedger; ledgerPath: string }> {
  const dir = getGscCacheDir(baseDir);
  const date = utcDateStamp();
  const ledgerPath = path.join(dir, `quota-${date}.json`);
  try {
    const raw = await fs.readFile(ledgerPath, "utf-8");
    const parsed = JSON.parse(raw) as QuotaLedger;
    if (parsed.date === date && parsed.countsBySite) {
      return { ledger: parsed, ledgerPath };
    }
  } catch {
    // Initialize fresh ledger for today
  }
  return { ledger: { date, countsBySite: {} }, ledgerPath };
}

export async function getGscQuotaSnapshot(
  siteUrl: string,
  baseDir?: string,
  dailyLimit = GSC_DAILY_INSPECTION_LIMIT
): Promise<{ usedToday: number; dailyLimit: number; remainingToday: number }> {
  const { ledger } = await loadLedger(baseDir);
  const usedToday = ledger.countsBySite[siteUrl] ?? 0;
  return {
    usedToday,
    dailyLimit,
    remainingToday: Math.max(0, dailyLimit - usedToday),
  };
}

export async function consumeGscInspectionQuota(
  siteUrl: string,
  baseDir?: string,
  dailyLimit = GSC_DAILY_INSPECTION_LIMIT
): Promise<{ usedToday: number; dailyLimit: number; remainingToday: number }> {
  const { ledger, ledgerPath } = await loadLedger(baseDir);
  const usedToday = ledger.countsBySite[siteUrl] ?? 0;

  if (usedToday >= dailyLimit) {
    throw new Error(
      `GSC URL Inspection daily quota limit reached (${usedToday}/${dailyLimit}) for ${siteUrl}. Cached results remain readable; retry after UTC midnight.`
    );
  }

  // Enforce per-minute burst guard (600 requests/min)
  const now = Date.now();
  const recent = (minuteWindowTimestamps.get(siteUrl) ?? []).filter(
    (ts) => now - ts < 60_000
  );
  if (recent.length >= GSC_MINUTE_INSPECTION_LIMIT) {
    throw new Error(
      `GSC URL Inspection per-minute quota (${GSC_MINUTE_INSPECTION_LIMIT}/min) reached for ${siteUrl}. Wait 60s and retry.`
    );
  }
  recent.push(now);
  minuteWindowTimestamps.set(siteUrl, recent);

  const nextCount = usedToday + 1;
  ledger.countsBySite[siteUrl] = nextCount;
  await fs.mkdir(path.dirname(ledgerPath), { recursive: true });
  await fs.writeFile(ledgerPath, JSON.stringify(ledger, null, 2), "utf-8");

  return {
    usedToday: nextCount,
    dailyLimit,
    remainingToday: Math.max(0, dailyLimit - nextCount),
  };
}

export function resetMinuteQuotaTracker(): void {
  minuteWindowTimestamps.clear();
}
