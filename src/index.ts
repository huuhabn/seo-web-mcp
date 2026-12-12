#!/usr/bin/env node
import { createCliProgram } from "./cli/commands.js";
import { loadEnv } from "./utils/env.js";

loadEnv();

const program = createCliProgram();
program.parseAsync(process.argv).catch((err) => {
  process.stderr.write(`[seo-web] Fatal: ${String(err)}\n`);
  process.exit(1);
});
