import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import { audit, inputs, metadata } from "../tests/fixtures/report-sources.js";

const output = process.argv[2];
if (!output) throw new Error("Pass an empty output directory for report artifacts.");
await mkdir(output, { recursive: true });
const path = (name: string) => resolve(join(output, name));
const injectedTitle = '</script><img id="untrusted-fixture" src="https://example.test/untrusted">';
const issues = Array.from({ length: 24 }, (_, index) => ({
  ...audit.issues[0],
  issueId: `fixture-${index}`,
  title: index === 0 ? injectedTitle : `Audit finding ${String(index).padStart(2, "0")}`,
  category: index % 3 === 0 ? "ai-geo" : "seo",
  severity: index % 2 ? "warning" : "critical",
  inlineEvidence: { displayValue: `Observed in the synthetic audit, sample ${index}` },
}));
const metadataWithBrand = { ...metadata, branding: {
  name: "Fieldnote Studio",
  logo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=",
} };
const sources = [
  { ...inputs[0], data: { ...audit, issues, scores: { ...audit.scores, "ai-geo": 64 } } },
  ...inputs.slice(1),
  { ...inputs[0], id: "aud_20261203_a1b2c4", observedAt: "2026-12-03T12:00:00.000Z", data: audit },
];
const requestPath = path("request.json");
await writeFile(requestPath, JSON.stringify({ metadata: metadataWithBrand, sources }), { flag: "wx" });
const exportFile = (input: string, format: string, filename: string) => execFileSync(
  process.execPath, ["bin/seo-web.mjs", "report", "export", input, "--format", format, "--output", path(filename)],
  { stdio: "inherit" }
);

for (const [format, file] of [
  ["html", "report.html"], ["pdf", "report.pdf"], ["issues-csv", "issues.csv"],
  ["metrics-csv", "metrics.csv"], ["json", "report.json"],
]) exportFile(requestPath, format, file);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-background-networking"],
});
try {
  const page = await browser.newPage();
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  page.on("pageerror", error => errors.push(String(error)));
  await page.setOfflineMode(true);
  await page.setViewport({ width: 1280, height: 900 });
  try {
    await page.goto(pathToFileURL(path("report.html")).href);
    console.log("HTML opened via file URL.");
  } catch (error) {
    if (!String(error).includes("ERR_BLOCKED_BY_ADMINISTRATOR")) throw error;
    console.log("File URL blocked by browser policy. Verifying the same HTML offline using setContent.");
    await page.goto("about:blank");
    await page.setContent(await readFile(path("report.html"), "utf8"));
  }
  await page.waitForSelector("footer");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Skip to report");
  if (page.url().startsWith("file:")) {
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => location.hash === "#overview");
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  assert.equal(await page.$("#untrusted-fixture"), null);
  assert.equal(await page.$eval("h1", element => element.textContent), "Technical audit");
  assert.equal(await page.$eval("header .project", element => element.textContent), "Fieldnote Studio");
  assert.equal(await page.$eval("header img", image => image.naturalWidth), 1);
  assert.ok(await page.$("meter"));
  assert.ok(await page.$("#history"));
  assert.ok(await page.evaluate(() => {
    const lab = Array.from(document.querySelectorAll("tr")).find(row => row.cells[0]?.textContent === "Lab LCP");
    const field = Array.from(document.querySelectorAll("tr")).find(row => row.cells[0]?.textContent === "CrUX p75 LCP");
    return lab?.cells[1]?.textContent === "2,100" && field?.cells[1]?.textContent === "2,600";
  }));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path("desktop.png") });
  const control = (label: string) => `label:has(> select):has(option[value="${label}"]) > select`;
  await page.click('button::-p-text(Next)');
  await page.waitForFunction(() => document.querySelector('[role="status"]')?.textContent?.startsWith("11–20"));
  await page.select(control("warning"), "warning");
  await page.select(control("ai-geo"), "ai-geo");
  await page.select(control("detected"), "detected");
  await page.select(control("name"), "name");
  await page.type('input[type="search"]', "fixture-15");
  await page.waitForFunction(() => document.querySelector('[role="status"]')?.textContent === "1–1 of 1 issues");
  await page.click(".screen-only summary");
  const detail = await page.$eval(".screen-only details", element => element.textContent);
  assert.match(detail ?? "", /fixture-15.*Confidence.*Observed in the synthetic audit/s);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await page.waitForSelector("h1");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path("mobile.png") });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  await page.setViewport({ width: 794, height: 1123 });
  await page.emulateMediaType("print");
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".print-only")!).display === "block");
  assert.ok(await page.$eval(".print-only", element => element.querySelectorAll("details[open]").length >= 24));
  assert.equal(await page.evaluate(() => {
    const printTables = [...document.querySelectorAll("table")].filter(table => table.getBoundingClientRect().width > 0);
    return printTables.every(table => table.scrollWidth <= table.clientWidth + 1);
  }), true);
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  const expectedTitles = {
    "wordpress-verification": "WordPress fix verification", monthly: "Monthly report", "executive-summary": "Executive summary",
  };
  for (const [type, title] of Object.entries(expectedTitles)) {
    const input = path(type + ".json");
    await writeFile(input, JSON.stringify({ metadata: { ...metadataWithBrand, type }, sources }), { flag: "wx" });
    exportFile(input, "html", type + ".html");
    await page.setContent(await readFile(path(type + ".html"), "utf8"));
    await page.waitForFunction(expected => document.querySelector("h1")?.textContent === expected, {}, title);
    assert.equal(await page.$eval("header .project", element => element.textContent), "Fieldnote Studio");
  }
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log("Offline, desktop, mobile, print, keyboard, filters, historical observations and numeric reconciliation passed.");
} finally {
  await browser.close();
}
