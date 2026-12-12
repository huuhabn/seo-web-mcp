import fs from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer";
import { getGscAuthStatus } from "../gsc/auth.js";
import { getConfiguredLiveSerpProviders } from "../rank/providers/index.js";
import { getDefaultDataDir } from "../lighthouse/store.js";
import {
  DoctorOutputSchema,
  type DoctorOutput,
} from "../schemas/doctor.schema.js";
import { getLoadedEnvFiles, loadEnv } from "../utils/env.js";
import { PACKAGE_VERSION } from "../utils/version.js";

function parseNodeMajorMinor(v: string): [number, number] {
  const [maj = "0", min = "0"] = v.replace(/^v/, "").split(".");
  return [Number(maj), Number(min)];
}

/**
 * Read-only runtime readiness check inspired by /seo doctor.
 * Verifies Node.js version, Chromium binary, cache writability, and optional API keys.
 */
export async function runSeoDoctor(
  onProgress?: (message: string) => void
): Promise<DoctorOutput> {
  loadEnv();
  const checks: DoctorOutput["checks"] = [];
  const dataDir = getDefaultDataDir();

  onProgress?.("Checking Node.js runtime & Chromium binary");

  // 1. Node.js version (>= 22.19)
  const [maj, min] = parseNodeMajorMinor(process.version);
  const nodeOk = maj > 22 || (maj === 22 && min >= 19);
  checks.push({
    name: "node_runtime",
    status: nodeOk ? "ok" : "fail",
    detail: nodeOk
      ? `Node.js ${process.version} meets >=22.19.0 requirement.`
      : `Node.js ${process.version} detected; upgrade to >=22.19.0 for Lighthouse 13.`,
  });

  // 2. Chrome / Chromium executable availability
  const chromePath =
    process.env.CHROME_PATH?.trim() ||
    (() => {
      try {
        return puppeteer.executablePath();
      } catch {
        return "";
      }
    })();

  if (chromePath) {
    const exists = await fs
      .access(chromePath)
      .then(() => true)
      .catch(() => false);
    checks.push({
      name: "chromium_binary",
      status: exists ? "ok" : "fail",
      detail: exists
        ? `Chromium binary available at ${chromePath}.`
        : `Configured Chromium path not found: ${chromePath}. Run 'pnpm exec puppeteer browsers install chrome' or set CHROME_PATH.`,
    });
  } else {
    checks.push({
      name: "chromium_binary",
      status: "fail",
      detail:
        "No Chromium executable resolved. Run 'pnpm approve-builds' / 'pnpm exec puppeteer browsers install chrome' or set CHROME_PATH.",
    });
  }

  // 3. Cache / Data directory accessibility (read-only check on existing or parent dir)
  const dirExists = await fs
    .access(dataDir)
    .then(() => true)
    .catch(() => false);
  const targetToCheck = dirExists ? dataDir : path.dirname(dataDir);
  const writable = await fs
    .access(targetToCheck, fs.constants.W_OK)
    .then(() => true)
    .catch(() => false);

  let cachedAuditsCount = 0;
  if (dirExists) {
    const entries = await fs.readdir(dataDir).catch(() => []);
    cachedAuditsCount = entries.filter((e) => e.startsWith("aud_")).length;
  }

  checks.push({
    name: "data_directory",
    status: writable ? "ok" : "fail",
    detail: writable
      ? `Data dir ${dataDir} is writable (${cachedAuditsCount} cached audit(s)).`
      : `Data dir ${targetToCheck} is not writable. Set SEO_CHECK_DATA_DIR to a writable folder.`,
  });

  // 4. Optional CrUX API Key
  const cruxKey = process.env.CRUX_API_KEY?.trim();
  checks.push({
    name: "crux_api_key",
    status: cruxKey ? "ok" : "warn",
    detail: cruxKey
      ? "CRUX_API_KEY is configured (real-user p75 field data enabled)."
      : "CRUX_API_KEY not set (optional; lab CDP trace still works without it).",
  });

  // 5. Optional Google Search Console API credentials
  onProgress?.("Checking GSC & Live SERP API credentials");
  const gscStatus = await getGscAuthStatus();
  checks.push({
    name: "gsc_api",
    status: gscStatus.configured
      ? "ok"
      : gscStatus.mode === "service-account"
        ? "fail"
        : "warn",
    detail: gscStatus.detail,
  });

  // 6. Optional Live SERP API credentials (Serper / SerpApi / DataForSEO)
  const serpProviders = getConfiguredLiveSerpProviders();
  checks.push({
    name: "serp_api",
    status: serpProviders.length > 0 ? "ok" : "warn",
    detail:
      serpProviders.length > 0
        ? `Live SERP API configured (${serpProviders.join(", ")}).`
        : "No Live SERP API key set (SERPER_API_KEY / SERPAPI_KEY / DATAFORSEO_AUTH); GSC rank mode and Puppeteer content brief fallback still work.",
  });

  // 7. .env file discovery
  const envFiles = getLoadedEnvFiles();
  checks.push({
    name: "env_file",
    status: "ok",
    detail:
      envFiles.length > 0
        ? `Loaded .env configuration from: ${envFiles.join(", ")}`
        : "No .env file loaded (using process environment variables; copy .env.example to .env if needed).",
  });

  const ready = checks.every((c) => c.status !== "fail");

  return DoctorOutputSchema.parse({
    ready,
    version: PACKAGE_VERSION,
    nodeVersion: process.version,
    dataDir,
    checks,
  });
}
