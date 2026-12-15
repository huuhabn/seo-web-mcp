import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const input = process.argv[2];
if (!input) throw new Error("Pass a report fixture JSON file.");
const cli = resolve(process.argv[3] ?? "bin/seo-web.mjs");
const transport = new StdioClientTransport({ command: process.execPath, args: [cli, "serve"] });
const client = new Client({ name: "report-smoke", version: "1.0.0" });
await client.connect(transport);
try {
  const tools = await client.listTools();
  assert.ok(tools.tools.some(tool => tool.name === "seo_export_report"));
  assert.ok(tools.tools.some(tool => tool.name === "seo_unified_report_export"));
  const report: unknown = JSON.parse(await readFile(input, "utf8"));
  const result = await client.callTool({
    name: "seo_unified_report_export", arguments: { report, format: "json" },
  });
  assert.equal(result.isError, undefined);
  const output = result.structuredContent as { content: string; encoding: string };
  assert.equal(output.encoding, "utf8");
  assert.equal(JSON.parse(output.content).version, 1);
  const invalid = await client.callTool({
    name: "seo_unified_report_export", arguments: { report: { version: 0 }, format: "json" },
  });
  assert.equal(invalid.isError, true);
  console.log("Legacy export tool listed, unified MCP export passed, invalid version rejected.");
} finally {
  await client.close();
}
