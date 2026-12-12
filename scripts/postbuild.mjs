#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const targets = [
  path.join(ROOT, "bin", "seo-web.mjs"),
  path.join(ROOT, "dist", "index.js"),
];

for (const filePath of targets) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`[postbuild] Expected executable file missing: ${filePath}`);
  }
  const head = fs.readFileSync(filePath, "utf-8").slice(0, 64);
  if (!head.startsWith("#!/usr/bin/env node")) {
    throw new Error(`[postbuild] Missing '#!/usr/bin/env node' shebang in ${filePath}`);
  }
  if (process.platform !== "win32") {
    fs.chmodSync(filePath, 0o755);
  }
}
