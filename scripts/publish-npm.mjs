#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const PKG_PATH = path.join(ROOT, "package.json");
const isWin = process.platform === "win32";

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    allowDirty: false,
    skipChecks: false,
    provenance: process.env.GITHUB_ACTIONS === "true",
    tag: null,
    otp: null,
    bump: null,
    registry: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--allow-dirty") opts.allowDirty = true;
    else if (arg === "--skip-checks") opts.skipChecks = true;
    else if (arg === "--provenance") opts.provenance = true;
    else if (arg === "--no-provenance") opts.provenance = false;
    else if (arg === "--tag") opts.tag = argv[++i];
    else if (arg === "--otp") opts.otp = argv[++i];
    else if (arg === "--bump") opts.bump = argv[++i];
    else if (arg === "--registry") opts.registry = argv[++i];
    else if (arg === "-h" || arg === "--help") {
      console.log(`Usage: node scripts/publish-npm.mjs [options]

Options:
  --dry-run            Run all checks and simulate npm publish without uploading
  --bump <type>        Bump version (patch | minor | major | prerelease) and sync manifests
  --tag <dist-tag>     npm dist-tag (default: "latest", or prerelease identifier if present)
  --otp <code>         One-time password for npm 2FA
  --provenance         Attach Sigstore provenance (auto-enabled on GitHub Actions)
  --no-provenance      Disable provenance explicitly
  --registry <url>     Custom npm registry URL
  --allow-dirty        Allow publishing with uncommitted git changes
  --skip-checks        Skip typecheck, unit tests, and build steps
`);
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

function run(cmd, args, options = {}) {
  const bin = isWin && (cmd === "npm" || cmd === "pnpm" || cmd === "npx")
    ? `${cmd}.cmd`
    : cmd;
  const label = `${cmd} ${args.join(" ")}`;
  if (!options.silent) {
    console.log(`\n> ${label}`);
  }
  return execFileSync(bin, args, {
    cwd: ROOT,
    stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    encoding: "utf-8",
    env: options.env ?? process.env,
  });
}

function readPackageJson() {
  return JSON.parse(fs.readFileSync(PKG_PATH, "utf-8"));
}

function checkNodeVersion() {
  const [maj = 0, min = 0] = process.versions.node.split(".").map(Number);
  if (maj < 22 || (maj === 22 && min < 19)) {
    throw new Error(
      `Node.js >= 22.19.0 is required to publish (detected v${process.versions.node}).`
    );
  }
}

function checkGitClean(allowDirty, dryRun) {
  if (allowDirty) return;
  try {
    const status = run("git", ["status", "--porcelain"], {
      capture: true,
      silent: true,
    }).trim();
    if (status.length > 0) {
      if (dryRun) {
        console.warn("[warn] Working tree has uncommitted changes (allowed in --dry-run).");
        return;
      }
      throw new Error(
        "Git working tree is not clean. Commit/stash changes or pass --allow-dirty."
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("not clean")) throw err;
    console.warn("[warn] Git repository not detected; skipping clean tree check.");
  }
}

function detectDistTag(version, explicitTag) {
  if (explicitTag) return explicitTag;
  const prerelease = version.match(/-([a-zA-Z0-9]+)/);
  if (prerelease?.[1]) {
    return prerelease[1].toLowerCase();
  }
  return "latest";
}

function checkAlreadyPublished(name, version, registry) {
  const args = ["view", `${name}@${version}`, "version"];
  if (registry) args.push("--registry", registry);
  try {
    const found = run("npm", args, { capture: true, silent: true }).trim();
    if (found === version) {
      throw new Error(
        `Version ${name}@${version} is already published on npm. Bump version first (e.g., --bump patch).`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("already published")) {
      throw err;
    }
    // 404 E404 from npm view means version does not exist yet -> safe to publish
  }
}

function verifyBuildEntry() {
  for (const rel of ["bin/seo-web.mjs", "dist/index.js"]) {
    const filePath = path.join(ROOT, rel);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Executable entry ${rel} not found. Run build before publishing.`);
    }
    const head = fs.readFileSync(filePath, "utf-8").slice(0, 64);
    if (!head.startsWith("#!/usr/bin/env node")) {
      throw new Error(`${rel} is missing the '#!/usr/bin/env node' shebang.`);
    }
    if (!isWin) {
      fs.chmodSync(filePath, 0o755);
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  checkNodeVersion();
  checkGitClean(opts.allowDirty, opts.dryRun);

  // 1. Optional version bump + sync all Multi-Agent plugin manifests
  if (opts.bump) {
    const allowedBumps = new Set(["patch", "minor", "major", "prerelease"]);
    if (!allowedBumps.has(opts.bump)) {
      throw new Error(`Invalid --bump value "${opts.bump}". Use patch|minor|major|prerelease.`);
    }
    run("npm", ["version", opts.bump, "--no-git-tag-version"]);
  }
  run("node", ["scripts/sync-version.mjs"]);

  const pkg = readPackageJson();
  const distTag = detectDistTag(pkg.version, opts.tag);
  console.log(`\nPreparing publish: ${pkg.name}@${pkg.version} (tag: ${distTag}, dryRun: ${opts.dryRun})`);

  // 2. Verify npm auth & ensure version is not already published
  if (!opts.dryRun) {
    const whoamiArgs = ["whoami"];
    if (opts.registry) whoamiArgs.push("--registry", opts.registry);
    try {
      const user = run("npm", whoamiArgs, { capture: true, silent: true }).trim();
      console.log(`Authenticated npm user: ${user}`);
    } catch {
      throw new Error("Not authenticated with npm. Run 'npm login' or set NODE_AUTH_TOKEN.");
    }
    checkAlreadyPublished(pkg.name, pkg.version, opts.registry);
  }

  // 3. Quality checks: typecheck -> unit tests -> build
  if (!opts.skipChecks) {
    const usesPnpm =
      fs.existsSync(path.join(ROOT, "pnpm-lock.yaml")) ||
      (process.env.npm_config_user_agent ?? "").toLowerCase().startsWith("pnpm/");
    const pm = usesPnpm ? "pnpm" : "npm";

    if (pm === "pnpm") {
      run("pnpm", ["typecheck"]);
      run("pnpm", ["test"]);
      run("pnpm", ["build"]);
    } else {
      run("npm", ["run", "typecheck"]);
      run("npm", ["test"]);
      run("npm", ["run", "build"]);
    }
  }

  verifyBuildEntry();

  // 4. Preview tarball contents
  run("npm", ["pack", "--dry-run"]);

  // 5. Publish (use --ignore-scripts to avoid double-running prepublishOnly checks)
  const publishArgs = [
    "publish",
    "--access",
    "public",
    "--tag",
    distTag,
    "--ignore-scripts",
  ];
  if (opts.provenance) publishArgs.push("--provenance");
  if (opts.otp) publishArgs.push("--otp", opts.otp);
  if (opts.registry) publishArgs.push("--registry", opts.registry);
  if (opts.dryRun) publishArgs.push("--dry-run");

  run("npm", publishArgs);

  console.log(
    opts.dryRun
      ? `\n[dry-run] Verified ${pkg.name}@${pkg.version} successfully (not uploaded).`
      : `\nPublished ${pkg.name}@${pkg.version} (tag: ${distTag}) to npm successfully!`
  );
}

try {
  main();
} catch (err) {
  console.error(`\n[publish-npm] Error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
