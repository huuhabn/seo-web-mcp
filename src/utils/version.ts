import fs from "node:fs";

function readPackageVersion(): string {
  try {
    const pkgUrl = new URL("../../package.json", import.meta.url);
    const raw = fs.readFileSync(pkgUrl, "utf-8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version.length > 0) {
      return parsed.version;
    }
  } catch {
    // Fallback if package.json is unavailable in a bundled environment.
  }
  return "0.0.0";
}

/** Package version read from package.json so runtime metadata stays in sync. */
export const PACKAGE_VERSION: string = readPackageVersion();
