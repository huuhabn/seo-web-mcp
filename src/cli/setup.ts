import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type SetupTarget = "codex" | "antigravity";
export type PackageManagerChoice = "npm" | "pnpm";

export interface SetupOptions {
  target: SetupTarget;
  scope: "user" | "project";
  packageManager?: PackageManagerChoice;
  slim?: boolean;
  dryRun?: boolean;
  clean?: boolean;
}

const BUNDLED_SKILLS = [
  "seo-audit",
  "seo-optimize",
  "seo-wp-optimize",
  "seo-gsc-fix",
  "seo-rank",
  "seo-write",
] as const;
const PNPM_SKILL_PREFIX = "pnpm-seo-web-mcp-";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

export function detectPackageManager(
  explicit?: PackageManagerChoice
): PackageManagerChoice {
  if (explicit) return explicit;
  const userAgent = process.env.npm_config_user_agent ?? "";
  return userAgent.toLowerCase().startsWith("pnpm/") ? "pnpm" : "npm";
}

async function copyDirRecursive(src: string, dest: string): Promise<void> {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath);
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
}

async function findDuplicateAgentSkills(skillsDir: string): Promise<string[]> {
  const entries = await fs.readdir(skillsDir).catch(() => [] as string[]);
  const bundledSet = new Set<string>(BUNDLED_SKILLS);
  const matches: string[] = [];
  for (const name of entries) {
    if (
      bundledSet.has(name) ||
      (name.startsWith(PNPM_SKILL_PREFIX) &&
        bundledSet.has(name.slice(PNPM_SKILL_PREFIX.length)))
    ) {
      matches.push(path.join(skillsDir, name));
    }
  }
  return matches.sort();
}

async function setupCodex(opts: SetupOptions): Promise<string[]> {
  const actions: string[] = [];
  const pm = detectPackageManager(opts.packageManager);
  const baseRoot = opts.scope === "project" ? process.cwd() : os.homedir();
  const configPath = path.join(baseRoot, ".codex", "config.toml");

  const command = pm === "pnpm" ? "pnpm" : "npx";
  const baseArgs =
    pm === "pnpm"
      ? ["dlx", "seo-web-mcp@latest", "serve"]
      : ["-y", "seo-web-mcp@latest", "serve"];
  if (opts.slim) baseArgs.push("--slim");
  const argsList = JSON.stringify(baseArgs);

  const tomlBlock = [
    "",
    `# Added by seo-web setup (${pm})`,
    "[mcp_servers.seo-check]",
    `command = "${command}"`,
    `args = ${argsList}`,
    "startup_timeout_sec = 30",
    "tool_timeout_sec = 120",
    "",
  ].join("\n");

  const existing = await fs.readFile(configPath, "utf-8").catch(() => "");
  const alreadyConfigured = /\[mcp_servers\.["']?seo-check["']?\]/.test(
    existing
  );

  if (!alreadyConfigured) {
    actions.push(`Write [mcp_servers.seo-check] (${command}) to ${configPath}`);
    if (!opts.dryRun) {
      await fs.mkdir(path.dirname(configPath), { recursive: true });
      await fs.writeFile(
        configPath,
        `${existing.trimEnd()}\n${tomlBlock}`,
        "utf-8"
      );
    }
  } else {
    actions.push(
      `Skip ${configPath} (already contains [mcp_servers.seo-check])`
    );
  }

  const codexSkillsDir =
    opts.scope === "project"
      ? path.join(baseRoot, ".agents", "skills")
      : path.join(baseRoot, ".codex", "skills");

  for (const skillName of BUNDLED_SKILLS) {
    const stalePnpm = path.join(codexSkillsDir, `${PNPM_SKILL_PREFIX}${skillName}`);
    const hasStale = await fs.lstat(stalePnpm).then(() => true).catch(() => false);
    if (hasStale) {
      actions.push(`Remove stale symlink/dir ${stalePnpm}`);
      if (!opts.dryRun) {
        await fs.rm(stalePnpm, { recursive: true, force: true });
      }
    }

    const skillSrc = path.join(PACKAGE_ROOT, "skills", skillName);
    const skillDest = path.join(codexSkillsDir, skillName);
    actions.push(`Install skill ${skillName} -> ${skillDest}`);
    if (!opts.dryRun) {
      await fs.rm(skillDest, { recursive: true, force: true });
      await copyDirRecursive(skillSrc, skillDest);
    }
  }

  return actions;
}

async function setupAntigravity(opts: SetupOptions): Promise<string[]> {
  const actions: string[] = [];
  const pluginDest =
    opts.scope === "project"
      ? path.join(process.cwd(), ".agents", "plugins", "seo-check")
      : path.join(os.homedir(), ".gemini", "config", "plugins", "seo-check");

  const filesToCopy = [
    ".antigravity-plugin",
    "mcp_config.json",
    "assets",
    "skills",
    "rules",
    "agents",
    "bin",
    "dist",
    "package.json",
  ];

  actions.push(
    `Install Antigravity plugin bundle (skills: ${BUNDLED_SKILLS.join(", ")}) -> ${pluginDest}`
  );
  if (!opts.dryRun) {
    await fs.mkdir(pluginDest, { recursive: true });
    for (const rel of filesToCopy) {
      const src = path.join(PACKAGE_ROOT, rel);
      const dest = path.join(pluginDest, rel);
      const stat = await fs.stat(src).catch(() => null);
      if (!stat) continue;
      if (stat.isDirectory()) {
        await fs.rm(dest, { recursive: true, force: true });
        await copyDirRecursive(src, dest);
      } else {
        await fs.copyFile(src, dest);
      }
    }
  }

  const sharedAgentsSkillsDir =
    opts.scope === "project"
      ? path.join(process.cwd(), ".agents", "skills")
      : path.join(os.homedir(), ".agents", "skills");
  const duplicates = await findDuplicateAgentSkills(sharedAgentsSkillsDir);
  if (duplicates.length > 0) {
    if (opts.clean) {
      for (const dupPath of duplicates) {
        actions.push(`Remove duplicate skill ${dupPath}`);
        if (!opts.dryRun) {
          await fs.rm(dupPath, { recursive: true, force: true });
        }
      }
    } else {
      actions.push(
        `Warning: found ${duplicates.length} duplicate skill(s) in ${sharedAgentsSkillsDir} that will appear twice in Antigravity (${duplicates.map((p) => path.basename(p)).join(", ")}). Re-run with --clean to remove them.`
      );
    }
  }

  const globalMcpPath = path.join(
    os.homedir(),
    ".gemini",
    "config",
    "mcp_config.json"
  );
  actions.push(
    `Plugin manifest ready. Validate with: agy plugin validate --strict "${pluginDest}" (global MCP file: ${globalMcpPath})`
  );

  return actions;
}

export async function runSetupCommand(opts: SetupOptions): Promise<string[]> {
  if (opts.target === "codex") {
    return setupCodex(opts);
  }
  return setupAntigravity(opts);
}
