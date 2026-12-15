import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { ReportDocument, ReportIssue, ReportMetric } from "../src/reports/document.js";
import { reportHistory } from "../src/reports/history.js";
import "./report.css";

const reportTypes = {
  "technical-audit": "Technical audit",
  "wordpress-verification": "WordPress fix verification",
  monthly: "Monthly report",
  "executive-summary": "Executive summary",
};
const units: Record<ReportMetric["unit"], string> = {
  count: "count", ms: "ms", unitless: "unitless", "score-100": "/ 100", points: "points", position: "position", ratio: "%",
};
const sourceLabels: Record<ReportMetric["source"], string> = {
  lighthouse: "Lighthouse", "seo-pro": "SEO Pro", crawler: "Site crawl", "cdp-lab": "CDP lab",
  crux: "CrUX field data", gsc: "Search Console", serper: "Serper", serpapi: "SerpApi",
  dataforseo: "DataForSEO", "audit-comparator": "Audit comparator", "content-heuristic": "Content heuristic",
};
const pageSize = 10;

function displayValue(metric: ReportMetric) {
  if (metric.availability !== "observed") return metric.availability;
  return new Intl.NumberFormat("en", { maximumSignificantDigits: 12 }).format(metric.unit === "ratio" ? metric.value * 100 : metric.value);
}

function metricTime(metric: Pick<ReportMetric, "observedAt" | "window">) {
  if (metric.window) return `${metric.window.start} to ${metric.window.end}`;
  return metric.observedAt ?? "Date unavailable";
}

function table(label: string, headings: string[], children: ReactNode) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table><thead><tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
      <tbody>{children}</tbody></table>
  </div>;
}

function MetricTable({ metrics, label }: { metrics: ReportMetric[]; label: string }) {
  return table(label, ["Observation", "Value", "Unit", "Source", "Observed", "Scope"], metrics.map((metric, index) =>
    <tr key={index}>
      <th scope="row">{metric.label}</th><td>{displayValue(metric)}</td><td>{units[metric.unit]}</td><td>{sourceLabels[metric.source]}</td>
      <td>{metricTime(metric)}</td><td>{Object.entries(metric.dimensions).map(([key, value]) => (
        <div key={key}><span className="muted">{key}</span> {String(value)}</div>
      ))}</td>
    </tr>
  ));
}

type IssueRow = { item: ReportIssue; sourceRunId: string; source: string };
const severities = { critical: 0, warning: 1, info: 2, unknown: 3 };

function IssueDetails({ row, report }: { row: IssueRow; report: ReportDocument }) {
  const { item, source, sourceRunId } = row;
  const evidence = report.evidence.filter(entry => entry.sourceRunId === sourceRunId && item.evidenceIds.includes(entry.id));
  return <details>
    <summary>{item.title}</summary>
    <dl className="details">
      <div><dt>Rule</dt><dd>{item.ruleId}</dd></div>
      <div><dt>Source</dt><dd>{source} · {sourceRunId}</dd></div>
      <div><dt>Confidence</dt><dd>{item.confidence}</dd></div>
      <div><dt>Affected count</dt><dd>{item.affectedCount ?? "Unknown"}</dd></div>
    </dl>
    {item.affectedUrls.length > 0 && <ul className="urls">{item.affectedUrls.map((url, index) => <li key={index}>{url}</li>)}</ul>}
    {evidence.map(entry => <p key={entry.id}><strong>{entry.label}. </strong>{entry.detail}</p>)}
    {item.recommendedAction && <p><strong>Recommended action. </strong>{item.recommendedAction}</p>}
  </details>;
}

function Issues({ rows, report }: { rows: IssueRow[]; report: ReportDocument }) {
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("severity");
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const filtered = rows.filter(({ item }) =>
    (!severity || item.severity === severity) && (!category || item.category === category) &&
    (!status || item.status === status) &&
    (!query || [item.title, item.ruleId, ...item.affectedUrls].some(text => text.toLowerCase().includes(query)))
  );
  filtered.sort(({ item: a }, { item: b }) => {
    if (sort === "name") return a.title.localeCompare(b.title, "en");
    if (sort === "affected") return (b.affectedCount ?? -1) - (a.affectedCount ?? -1);
    return severities[a.severity] - severities[b.severity];
  });
  const pages = Math.ceil(filtered.length / pageSize);
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const select = (label: string, value: string, values: string[], change: (value: string) => void) => (
    <label>{label}<select value={value} onChange={event => { change(event.target.value); setPage(0); }}>
      <option value="">All</option>{values.map(option => <option key={option} value={option}>{option}</option>)}
    </select></label>
  );
  const renderIssues = (data: IssueRow[], label: string) => table(label, ["Issue and evidence", "Severity", "Category", "Status"], data.map((row, index) => (
    <tr key={`${row.sourceRunId}:${row.item.ruleId}:${index}`}>
      <td><IssueDetails row={row} report={report} /></td><td><span className={`severity ${row.item.severity}`}>{row.item.severity}</span></td>
      <td>{row.item.category}</td><td>{row.item.status}</td>
    </tr>
  )));
  return <section aria-labelledby="issues">
    <h2 id="issues">Issues</h2>
    {rows.length ? <>
      <div className="screen-only">
        <div className="filters">
          <label>Search issues<input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label>
          {select("Severity", severity, Object.keys(severities), setSeverity)}
          {select("Category", category, [...new Set(rows.map(({ item }) => item.category))].sort(), setCategory)}
          {select("Status", status, [...new Set(rows.map(({ item }) => item.status))].sort(), setStatus)}
          <label>Sort<select value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}>
            <option value="severity">Severity</option><option value="name">Issue name</option><option value="affected">Affected count</option>
          </select></label>
        </div>
        <p role="status">{filtered.length ? `${page * pageSize + 1}–${page * pageSize + visible.length} of ${filtered.length} issues` : "No issues match the filters."}</p>
        {visible.length > 0 && renderIssues(visible, "Filtered issues")}
        {pages > 1 && <div className="pagination">
          <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <button type="button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </div>
      <div className="print-only">{renderIssues(rows, "All reported issues")}</div>
    </> : <p>No issues were included in these results.</p>}
  </section>;
}

function Report({ document }: { document: ReportDocument }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function expandDetails() {
      root.current?.querySelectorAll<HTMLDetailsElement>(".print-only details").forEach(element => { element.open = true; });
    }
    expandDetails();
  }, []);
  const sections = document.sections.map((section, index) => ({ ...section, anchor: `section-${index + 1}` }));
  const rows = sections.flatMap(({ title, issues, sourceRunId }) => issues.map(item => ({ source: title, sourceRunId, item })));
  const history = reportHistory(document);
  const highlights = sections.flatMap(section =>
    section.metrics.slice(0, 2).map(metric => ({ metric, id: section.id, anchor: section.anchor }))
  ).slice(0, 6);
  return <div className="report-shell" ref={root}>
    <a className="skip" href="#overview">Skip to report</a>
    <header>
      <div className="identity">
        {document.branding?.logo && <img className="logo" src={document.branding.logo} alt="" />}
        <div><div className="project">{document.branding?.name ?? document.project.name ?? document.project.site}</div>
          <h1>{reportTypes[document.type]}</h1><p>{document.project.site}</p></div>
      </div>
      <div className="report-date">
        <span>Generated <time dateTime={document.generatedAt}>{document.generatedAt}</time></span>
        <button type="button" className="screen-only" onClick={() => window.print()}>Print report</button>
      </div>
    </header>
    <nav aria-label="Report sections">
      <a href="#overview">Overview</a><a href="#issues">Issues</a>
      {sections.map(section => <a href={`#${section.anchor}`} key={section.id}
        aria-label={`${section.title}, run ${section.sourceRunId}`}>{section.title}</a>)}
      {history.length > 0 && <a href="#history">History</a>}
      {document.runtimeErrors.length > 0 && <a href="#errors">Run errors</a>}
    </nav>
    <main>
      <section aria-labelledby="overview">
        <h2 id="overview" tabIndex={-1}>Overview</h2>
        <div className="overview">
          <div><span>Coverage</span><strong className="capitalize">{document.coverage}</strong></div>
          <div><span>Source runs</span><strong>{document.sources.length}</strong></div>
          <div><span>Issue entries</span><strong>{rows.length}</strong></div>
        </div>
        <p><strong>Scope. </strong>{document.scope.targets.join(", ") || "Targets unavailable"} · {metricTime({ observedAt: null, window: document.scope.window })}</p>
        {highlights.length > 0 && <ul className="cards">{highlights.map(({ metric, id, anchor }, index) => (
          <li key={`${id}:${index}`}>
            <a href={`#${anchor}`}>{metric.label}</a>
            <strong>{displayValue(metric)} {metric.availability === "observed" && metric.unit !== "count" &&
              <small>{units[metric.unit]}</small>}</strong>
            {metric.unit === "score-100" && metric.availability === "observed" &&
              <meter min={0} max={100} value={metric.value} aria-label={metric.label} />}
            <span>{sourceLabels[metric.source]} · {metricTime(metric)}</span>
          </li>
        ))}</ul>}
        {table("Source runs", ["Run", "Engine", "Coverage", "Observed"], document.sources.map(source => (
          <tr key={source.id}><th scope="row">{source.id}</th><td>{source.engine}</td><td>{source.coverage}</td><td>{metricTime(source)}</td></tr>
        )))}
      </section>
      <Issues rows={rows} report={document} />
      {sections.map(section => <section key={section.id} aria-labelledby={section.anchor}>
        <h2 id={section.anchor}>{section.title}</h2>
        <p className="muted">{section.sourceRunId} · Coverage {section.coverage}</p>
        {section.notes.length > 0 && <ul className="section-notes">{section.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
        {section.metrics.length > 0 && <MetricTable label={section.title + " metrics"} metrics={section.metrics} />}
      </section>)}
      {history.length > 0 && <section aria-labelledby="history">
        <h2 id="history">Observation history</h2>
        {history.map((metrics, index) => <div key={index}>
          <h3>{metrics[0].label}</h3><MetricTable metrics={metrics} label={metrics[0].label + " history"} />
        </div>)}
      </section>}
      {document.runtimeErrors.length > 0 && <section aria-labelledby="errors">
        <h2 id="errors">Run errors</h2>
        {table("Run errors", ["Run", "Subject", "Message"], document.runtimeErrors.map((error, index) => (
          <tr key={index}><th scope="row">{error.sourceRunId}</th><td>{error.subject ?? "Run"}</td><td>{error.message}</td></tr>
        )))}
      </section>}
    </main>
    <footer>SEO Web MCP · Report {document.id}</footer>
  </div>;
}

const root = document.getElementById("report");
const data = document.getElementById("report-data");
if (root && data?.textContent) {
  createRoot(root).render(<Report document={JSON.parse(data.textContent) as ReportDocument} />);
}
