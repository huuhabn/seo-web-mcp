import type { ReportDocument, ReportMetric } from "./document.js";

export function reportHistory(document: ReportDocument): ReportMetric[][] {
  const series = new Map<string, Map<string, ReportMetric[]>>();
  for (const section of document.sections) {
    for (const metric of section.metrics) {
      const date = metric.window?.start ?? metric.observedAt;
      if (!date || metric.availability !== "observed") continue;
      const dimensions = Object.entries(metric.dimensions).sort(([a], [b]) => a.localeCompare(b, "en"));
      const key = JSON.stringify([metric.source, metric.key, metric.unit, dimensions, metric.window !== null]);
      const points = series.get(key) ?? new Map<string, ReportMetric[]>();
      const slot = metric.window ? `${metric.window.start}/${metric.window.end}` : date;
      const bucket = points.get(slot) ?? [];
      bucket.push(metric);
      points.set(slot, bucket);
      series.set(key, points);
    }
  }
  return [...series.values()]
    .filter(series => series.size > 1)
    .map(series => [...series.values()].flat().sort((a, b) =>
      Date.parse(a.window?.start ?? a.observedAt ?? "") - Date.parse(b.window?.start ?? b.observedAt ?? "")));
}
