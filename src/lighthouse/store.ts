import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Result as LighthouseResult } from "lighthouse";

const AUDIT_ID_REGEX = /^aud_\d{8}_[a-f0-9]{6}$/;
const MAX_LHR_CACHE_ENTRIES = 8;

const lhrMemoryCache = new Map<string, LighthouseResult>();

function cacheKey(auditId: string, baseDir: string): string {
  return `${path.resolve(baseDir)}::${auditId}`;
}

function setLhrCache(key: string, lhr: LighthouseResult): void {
  if (lhrMemoryCache.has(key)) {
    lhrMemoryCache.delete(key);
  } else if (lhrMemoryCache.size >= MAX_LHR_CACHE_ENTRIES) {
    const oldest = lhrMemoryCache.keys().next().value;
    if (oldest !== undefined) lhrMemoryCache.delete(oldest);
  }
  lhrMemoryCache.set(key, lhr);
}

export function clearLhrMemoryCache(): void {
  lhrMemoryCache.clear();
}

export function getDefaultDataDir(): string {
  const configured =
    process.env.SEO_CHECK_DATA_DIR ||
    process.env.PLUGIN_DATA ||
    process.env.CLAUDE_PLUGIN_DATA;

  if (configured && configured.trim().length > 0) {
    return path.resolve(configured.trim());
  }

  const cwd = process.cwd();
  const isRoot = path.resolve(cwd) === path.parse(cwd).root;
  if (!isRoot) {
    try {
      fsSync.accessSync(cwd, fsSync.constants.W_OK);
      return path.join(cwd, ".seo-check", "reports");
    } catch {
      // Fallback to os.tmpdir() when cwd is not writable
    }
  }
  return path.join(os.tmpdir(), "seo-web-mcp");
}

export function createAuditId(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex");
  return `aud_${date}_${suffix}`;
}

export function resolveAuditDir(
  auditId: string,
  baseDir: string = getDefaultDataDir()
): string {
  if (!AUDIT_ID_REGEX.test(auditId)) {
    throw new Error(`Invalid auditId format: "${auditId}"`);
  }
  return path.join(baseDir, auditId);
}

export async function saveAuditArtifacts(
  auditId: string,
  lhr: LighthouseResult,
  htmlReport: string | undefined,
  baseDir: string = getDefaultDataDir()
): Promise<{ jsonReport: string; htmlReport: string }> {
  const dir = resolveAuditDir(auditId, baseDir);
  await fs.mkdir(dir, { recursive: true });

  const jsonReport = path.join(dir, "report.json");
  const htmlPath = path.join(dir, "report.html");

  const writeTasks: Array<Promise<void>> = [
    fs.writeFile(jsonReport, JSON.stringify(lhr), "utf-8"),
  ];
  if (htmlReport) {
    writeTasks.push(fs.writeFile(htmlPath, htmlReport, "utf-8"));
  }
  await Promise.all(writeTasks);

  setLhrCache(cacheKey(auditId, baseDir), lhr);
  return { jsonReport, htmlReport: htmlPath };
}

export async function loadAuditLhr(
  auditId: string,
  baseDir: string = getDefaultDataDir()
): Promise<LighthouseResult> {
  const dir = resolveAuditDir(auditId, baseDir);
  const key = cacheKey(auditId, baseDir);
  const cached = lhrMemoryCache.get(key);
  if (cached) {
    // Refresh LRU order
    lhrMemoryCache.delete(key);
    lhrMemoryCache.set(key, cached);
    return cached;
  }

  const jsonPath = path.join(dir, "report.json");
  const raw = await fs.readFile(jsonPath, "utf-8").catch(() => {
    throw new Error(
      `Audit "${auditId}" not found in cache. Run seo_lighthouse_audit first.`
    );
  });

  const parsed = JSON.parse(raw) as LighthouseResult;
  setLhrCache(key, parsed);
  return parsed;
}
