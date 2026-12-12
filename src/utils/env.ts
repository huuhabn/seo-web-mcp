import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

const KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const EXAMPLE_ENV_REGEX = /^\.env(\..+)?\.example$/i;

function isExampleEnvFile(filePath: string): boolean {
  return EXAMPLE_ENV_REGEX.test(path.basename(filePath));
}

const loadedEnvFiles = new Set<string>();

export interface LoadEnvOptions {
  /** Explicit .env file path (overrides default .env discovery). */
  envFile?: string;
  /** Working directory to search for .env (defaults to process.cwd()). */
  cwd?: string;
  /** Package root fallback directory to search for .env. */
  packageRoot?: string;
  /** Overwrite variables that are already set in process.env. */
  override?: boolean;
  /** Allow auto-discovery during Vitest / NODE_ENV=test runs (for unit tests). */
  allowInTest?: boolean;
}

function isTestRuntime(): boolean {
  return process.env.VITEST === "true" || process.env.NODE_ENV === "test";
}

function unescapeDoubleQuoted(raw: string): string {
  return raw.replace(/\\([nrt\\"'])/g, (_, ch: string) => {
    switch (ch) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      default:
        return ch;
    }
  });
}

function stripInlineComment(raw: string): string {
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === "#" && i > 0 && /\s/.test(raw[i - 1]!)) {
      return raw.slice(0, i).trimEnd();
    }
  }
  return raw.trimEnd();
}

/**
 * Parses `.env` file contents into key/value pairs.
 * Supports `export KEY=VAL`, single/double/backtick quotes, multiline quoted values,
 * `#` comments, and preserves `#` inside URLs when not preceded by whitespace.
 */
export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const src = content.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const len = src.length;
  let i = 0;

  while (i < len) {
    while (i < len && (src[i] === " " || src[i] === "\t" || src[i] === "\n")) {
      i += 1;
    }
    if (i >= len) break;

    if (src[i] === "#") {
      while (i < len && src[i] !== "\n") i += 1;
      continue;
    }

    const lineStart = i;
    if (src.startsWith("export", i) && /[ \t]/.test(src[i + 6] ?? "")) {
      i += 6;
      while (i < len && (src[i] === " " || src[i] === "\t")) i += 1;
    }

    const eqIdx = src.indexOf("=", i);
    const nlIdx = src.indexOf("\n", i);
    if (eqIdx === -1 || (nlIdx !== -1 && eqIdx > nlIdx)) {
      i = nlIdx === -1 ? len : nlIdx + 1;
      continue;
    }

    const key = src.slice(i, eqIdx).trim();
    if (!KEY_REGEX.test(key)) {
      i = nlIdx === -1 ? len : nlIdx + 1;
      continue;
    }

    i = eqIdx + 1;
    while (i < len && (src[i] === " " || src[i] === "\t")) i += 1;

    const quote = src[i];
    if (quote === '"' || quote === "'" || quote === "`") {
      i += 1;
      const valStart = i;
      let escaped = false;
      while (i < len) {
        const ch = src[i]!;
        if (quote === '"' && ch === "\\" && !escaped) {
          escaped = true;
          i += 1;
          continue;
        }
        if (ch === quote && !escaped) {
          break;
        }
        escaped = false;
        i += 1;
      }
      const rawVal = src.slice(valStart, i);
      result[key] = quote === '"' ? unescapeDoubleQuoted(rawVal) : rawVal;
      if (i < len && src[i] === quote) i += 1;
      while (i < len && src[i] !== "\n") i += 1;
    } else {
      const end = nlIdx === -1 ? len : nlIdx;
      const rawVal = src.slice(i, end);
      result[key] = stripInlineComment(rawVal).trim();
      i = end;
    }

    if (i === lineStart) i += 1;
  }

  return result;
}

/**
 * Loads a single `.env` file into `process.env`.
 * Existing `process.env` keys are preserved unless `override` is true.
 */
export function loadEnvFile(
  filePath: string,
  options: { override?: boolean; required?: boolean } = {}
): boolean {
  const resolved = path.resolve(filePath);
  if (isExampleEnvFile(resolved)) {
    if (options.required) {
      throw new Error(
        `Refusing to load template file "${resolved}". Copy it to ".env" instead.`
      );
    }
    return false;
  }

  if (!fs.existsSync(resolved)) {
    if (options.required) {
      throw new Error(`Environment file not found: ${resolved}`);
    }
    return false;
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile()) {
    if (options.required) {
      throw new Error(`Environment path is not a file: ${resolved}`);
    }
    return false;
  }

  const parsed = parseDotEnv(fs.readFileSync(resolved, "utf-8"));
  for (const [key, value] of Object.entries(parsed)) {
    const alreadySet = Object.prototype.hasOwnProperty.call(process.env, key);
    if (!alreadySet || options.override) {
      process.env[key] = value;
    }
  }

  loadedEnvFiles.add(resolved);
  return true;
}

/**
 * Discovers and loads `.env` files in priority order:
 * 1. Explicit `options.envFile` or `process.env.SEO_CHECK_ENV_FILE`
 * 2. `<cwd>/.env`
 * 3. `<packageRoot>/.env` (fallback when invoked globally / via MCP from another cwd)
 */
export function loadEnv(options: LoadEnvOptions = {}): string[] {
  const cwd = options.cwd ?? process.cwd();
  const explicit =
    options.envFile?.trim() || process.env.SEO_CHECK_ENV_FILE?.trim();

  if (isTestRuntime() && !options.allowInTest && !options.envFile) {
    return [];
  }

  if (explicit) {
    const target = path.resolve(cwd, explicit);
    loadEnvFile(target, { override: options.override, required: true });
    return [target];
  }

  const candidates = new Set<string>([
    path.resolve(cwd, ".env"),
    path.resolve(options.packageRoot ?? DEFAULT_PACKAGE_ROOT, ".env"),
  ]);

  const loaded: string[] = [];
  for (const candidate of candidates) {
    if (loadEnvFile(candidate, { override: options.override })) {
      loaded.push(candidate);
    }
  }
  return loaded;
}

export function getLoadedEnvFiles(): string[] {
  return [...loadedEnvFiles];
}

export function resolveTargetEnvFile(explicitEnvFile?: string, cwd = process.cwd()): string {
  if (explicitEnvFile?.trim()) {
    return path.resolve(cwd, explicitEnvFile.trim());
  }
  const envFromProcess = process.env.SEO_CHECK_ENV_FILE?.trim();
  if (envFromProcess) {
    return path.resolve(cwd, envFromProcess);
  }
  const loaded = getLoadedEnvFiles();
  if (loaded.length > 0) {
    return loaded[0]!;
  }
  return path.resolve(cwd, ".env");
}

function formatEnvValue(val: string): string {
  if (/[\s#"'`]/.test(val)) {
    return JSON.stringify(val);
  }
  return val;
}

/**
 * Updates or appends environment variables in a `.env` file while preserving
 * existing comments and unrelated entries. Passing `null` comments out the key.
 */
export function upsertEnvFile(
  envPath: string,
  updates: Record<string, string | null>
): string {
  const existing = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf-8").replace(/\r\n?/g, "\n")
    : "";
  const lines = existing ? existing.split("\n") : [];
  const handled = new Set<string>();

  const nextLines = lines.map((line) => {
    for (const [key, value] of Object.entries(updates)) {
      const activeMatch = line.match(new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`));
      const commentedMatch = line.match(new RegExp(`^\\s*#\\s*${key}\\s*=`));
      if (activeMatch || (commentedMatch && value !== null)) {
        if (handled.has(key)) return line;
        handled.add(key);
        if (value === null) {
          return `# ${key}=`;
        }
        return `${key}=${formatEnvValue(value)}`;
      }
    }
    return line;
  });

  for (const [key, value] of Object.entries(updates)) {
    if (handled.has(key) || value === null) continue;
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== "") {
      nextLines.push("");
    }
    nextLines.push(`${key}=${formatEnvValue(value)}`);
  }

  fs.mkdirSync(path.dirname(envPath), { recursive: true });
  const finalContent = `${nextLines.join("\n").replace(/\n+$/, "")}\n`;
  fs.writeFileSync(envPath, finalContent, "utf-8");

  for (const [key, value] of Object.entries(updates)) {
    if (value === null) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  return envPath;
}

export function clearLoadedEnvFilesForTest(): void {
  loadedEnvFiles.clear();
}
