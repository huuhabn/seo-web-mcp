import fs from "node:fs";
import path from "node:path";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf-8"));
const version = pkg.version;

const manifestPaths = [
  ".antigravity-plugin/plugin.json",
  ".codex-plugin/plugin.json",
  ".claude-plugin/plugin.json",
  ".agents/plugins/marketplace.json",
  "gemini-extension.json",
  ".codex-plugin/mcp.json",
];

function replacePackagePin(obj) {
  if (Array.isArray(obj)) return obj.map(replacePackagePin);
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) {
      if (k === "version" && typeof v === "string") {
        obj[k] = version;
      } else {
        obj[k] = replacePackagePin(v);
      }
    }
    return obj;
  }
  if (typeof obj === "string") {
    return obj.replace(
      /seo-web-mcp@[0-9]+\.[0-9]+\.[0-9]+(-[\w.]+)?/g,
      `seo-web-mcp@${version}`
    );
  }
  return obj;
}

for (const rel of manifestPaths) {
  const fullPath = path.resolve(rel);
  if (!fs.existsSync(fullPath)) continue;
  const parsed = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
  const updated = replacePackagePin(parsed);
  fs.writeFileSync(fullPath, `${JSON.stringify(updated, null, 2)}\n`, "utf-8");
  console.log(`Synced ${rel} -> v${version}`);
}
