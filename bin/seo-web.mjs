#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entryPath = path.resolve(__dirname, "..", "dist", "index.js");

if (!fs.existsSync(entryPath)) {
  process.stderr.write(
    "[seo-web] Build output dist/index.js not found. Run 'pnpm build' or 'npm run build' first.\n"
  );
  process.exit(1);
}

await import(pathToFileURL(entryPath).href);
