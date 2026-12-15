import { expect, it } from "vitest";
import { audit, comparison, crawl, cwv, gsc, rankGsc, rankLive } from "./fixtures/report-sources.js";

it("loads schema-validated report fixtures with explicit missing and partial data", () => {
  expect(audit.scores.a11y).toBeNull();
  expect(audit.scores["ai-geo"]).toBeUndefined();
  expect(crawl.meta.partialCrawl).toBe(true);
  expect(crawl.issues.brokenPages[0].status).toBeNull();
  expect(cwv.labMetrics.cls).toBe(0);
  expect(cwv.labMetrics.inpMs).toBeUndefined();
  expect(cwv.cruxFieldData?.p75.inpMs).toBeNull();
  expect(gsc.results[1].error).toBe("Inspection unavailable.");
  expect(rankGsc.results[0].gscAvgPosition).toBe(4.25);
  expect(rankGsc.results[0].liveSerpPosition).toBeNull();
  expect(rankLive.results[1].liveSerpPosition).toBeNull();
  expect(rankLive.runtimeErrors).toHaveLength(1);
  expect(comparison.scoreDeltas.a11y?.delta).toBeNull();
});
