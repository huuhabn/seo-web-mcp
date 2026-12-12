import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveGscSiteUrl } from "../src/gsc/auth.js";
import { getDefaultDataDir } from "../src/lighthouse/store.js";
import {
  clearLoadedEnvFilesForTest,
  getLoadedEnvFiles,
  loadEnv,
  loadEnvFile,
  parseDotEnv,
  upsertEnvFile,
} from "../src/utils/env.js";
import { resolveWpAuthHeader } from "../src/wordpress/client.js";

const ROOT = path.resolve(import.meta.dirname, "..");

const TEST_KEYS = [
  "CRUX_API_KEY",
  "WP_SITE_URL",
  "WP_MCP_AUTH_TOKEN",
  "WP_USERNAME",
  "WP_APP_PASSWORD",
  "GSC_SITE_URL",
  "GSC_SERVICE_ACCOUNT_JSON",
  "SEO_CHECK_DATA_DIR",
  "SEO_CHECK_ENV_FILE",
  "ENV_TEST_FOO",
  "ENV_TEST_BAR",
  "ENV_TEST_MULTI",
] as const;

describe(".env configuration & .env.example", () => {
  let tempRoot: string;
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(async () => {
    clearLoadedEnvFilesForTest();
    for (const key of TEST_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    tempRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "seo-check-env-"));
  });

  afterEach(async () => {
    clearLoadedEnvFilesForTest();
    for (const key of TEST_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    await fsp.rm(tempRoot, { recursive: true, force: true });
  });

  it("includes .env.example documenting all supported environment variables", () => {
    const examplePath = path.join(ROOT, ".env.example");
    expect(fs.existsSync(examplePath)).toBe(true);
    const content = fs.readFileSync(examplePath, "utf-8");

    const requiredVars = [
      "SEO_CHECK_DATA_DIR",
      "CHROME_PATH",
      "SEO_CHECK_BROWSER_IDLE_MS",
      "SEO_CHECK_ENV_FILE",
      "CRUX_API_KEY",
      "WP_SITE_URL",
      "WP_MCP_AUTH_TOKEN",
      "WP_USERNAME",
      "WP_APP_PASSWORD",
      "GSC_SITE_URL",
      "GOOGLE_APPLICATION_CREDENTIALS",
      "GSC_SERVICE_ACCOUNT_JSON",
      "GSC_CLIENT_ID",
      "GSC_CLIENT_SECRET",
      "GSC_REFRESH_TOKEN",
      "SERPER_API_KEY",
      "SERPAPI_KEY",
      "DATAFORSEO_AUTH",
    ];

    for (const name of requiredVars) {
      expect(content).toContain(name);
    }
  });

  it("parses comments, export prefixes, inline comments, URLs, quotes, and multiline values", () => {
    const raw = [
      "\uFEFF# Comment line",
      "export ENV_TEST_FOO=hello # trailing comment",
      "WP_SITE_URL=https://example.com/#section",
      `GSC_SERVICE_ACCOUNT_JSON='{"client_email":"a@b.iam","private_key":"line1\\nline2"}'`,
      'ENV_TEST_MULTI="first line\\nsecond line',
      'third line"',
      "CRUX_API_KEY=",
    ].join("\r\n");

    const parsed = parseDotEnv(raw);
    expect(parsed).toEqual({
      ENV_TEST_FOO: "hello",
      WP_SITE_URL: "https://example.com/#section",
      GSC_SERVICE_ACCOUNT_JSON:
        '{"client_email":"a@b.iam","private_key":"line1\\nline2"}',
      ENV_TEST_MULTI: "first line\nsecond line\nthird line",
      CRUX_API_KEY: "",
    });
  });

  it("loads cwd .env before packageRoot .env and never overwrites existing process.env", async () => {
    const cwdDir = path.join(tempRoot, "project");
    const pkgDir = path.join(tempRoot, "package");
    await fsp.mkdir(cwdDir, { recursive: true });
    await fsp.mkdir(pkgDir, { recursive: true });

    await fsp.writeFile(
      path.join(cwdDir, ".env"),
      "GSC_SITE_URL=sc-domain:cwd.test\nWP_USERNAME=cwd_user\n",
      "utf-8"
    );
    await fsp.writeFile(
      path.join(pkgDir, ".env"),
      "GSC_SITE_URL=sc-domain:pkg.test\nWP_APP_PASSWORD=pkg_pass\nSEO_CHECK_DATA_DIR=/tmp/pkg-data\n",
      "utf-8"
    );

    process.env.ENV_TEST_BAR = "from_shell";
    await fsp.writeFile(
      path.join(cwdDir, ".env"),
      "ENV_TEST_BAR=from_dotenv\nGSC_SITE_URL=sc-domain:cwd.test\nWP_USERNAME=cwd_user\n",
      "utf-8"
    );

    const loaded = loadEnv({ cwd: cwdDir, packageRoot: pkgDir, allowInTest: true });
    expect(loaded).toEqual([
      path.resolve(cwdDir, ".env"),
      path.resolve(pkgDir, ".env"),
    ]);
    expect(getLoadedEnvFiles()).toEqual(loaded);

    expect(process.env.ENV_TEST_BAR).toBe("from_shell");
    expect(resolveGscSiteUrl()).toBe("sc-domain:cwd.test");
    expect(resolveWpAuthHeader()).toBe(
      `Basic ${Buffer.from("cwd_user:pkg_pass", "utf-8").toString("base64")}`
    );
    expect(getDefaultDataDir()).toBe(path.resolve("/tmp/pkg-data"));
  });

  it("supports explicit envFile with override and errors when explicit file is missing", async () => {
    const customEnv = path.join(tempRoot, ".env.custom");
    await fsp.writeFile(customEnv, "GSC_SITE_URL=https://override.test/\n", "utf-8");

    process.env.GSC_SITE_URL = "https://initial.test/";
    loadEnv({ envFile: customEnv, override: true });
    expect(resolveGscSiteUrl()).toBe("https://override.test/");

    expect(() =>
      loadEnv({ envFile: path.join(tempRoot, ".env.missing") })
    ).toThrow(/Environment file not found/);
  });

  it("never loads .env.example automatically or when passed explicitly", async () => {
    const projectDir = path.join(tempRoot, "only-example");
    await fsp.mkdir(projectDir, { recursive: true });
    const examplePath = path.join(projectDir, ".env.example");
    await fsp.writeFile(
      examplePath,
      "WP_SITE_URL=https://should-never-load.test\n",
      "utf-8"
    );

    const loaded = loadEnv({
      cwd: projectDir,
      packageRoot: projectDir,
      allowInTest: true,
    });
    expect(loaded).toEqual([]);
    expect(process.env.WP_SITE_URL).toBeUndefined();
    expect(loadEnvFile(examplePath)).toBe(false);
    expect(() => loadEnv({ envFile: examplePath })).toThrow(
      /Refusing to load template file/
    );
  });

  it("defaults getDefaultDataDir() to <cwd>/.seo-check/reports when env overrides are unset", () => {
    delete process.env.SEO_CHECK_DATA_DIR;
    delete process.env.PLUGIN_DATA;
    delete process.env.CLAUDE_PLUGIN_DATA;

    expect(getDefaultDataDir()).toBe(
      path.join(process.cwd(), ".seo-check", "reports")
    );
  });

  it("upserts GSC_REFRESH_TOKEN and comments out stale GSC_ACCESS_TOKEN in .env", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "seo-env-upsert-"));
    const envPath = path.join(tmpDir, ".env");
    fs.writeFileSync(
      envPath,
      "# header\nGSC_SITE_URL=https://ecocoir.vn/\nGSC_REFRESH_TOKEN=old-token\nGSC_ACCESS_TOKEN=stale-access\n",
      "utf-8"
    );

    upsertEnvFile(envPath, {
      GSC_REFRESH_TOKEN: "new-refresh-token",
      GSC_ACCESS_TOKEN: null,
      GSC_CLIENT_ID: "cid-123",
    });

    const updated = fs.readFileSync(envPath, "utf-8");
    expect(updated).toContain("# header");
    expect(updated).toContain("GSC_SITE_URL=https://ecocoir.vn/");
    expect(updated).toContain("GSC_REFRESH_TOKEN=new-refresh-token");
    expect(updated).toContain("# GSC_ACCESS_TOKEN=");
    expect(updated).toContain("GSC_CLIENT_ID=cid-123");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
