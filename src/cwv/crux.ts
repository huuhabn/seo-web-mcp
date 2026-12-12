import type { CwvTraceOutput } from "../schemas/extended.schema.js";

const CRUX_ENDPOINT =
  "https://chromeuxreport.googleapis.com/v1/records:queryRecord";

interface CruxApiResponse {
  record?: {
    metrics?: {
      largest_contentful_paint?: { percentiles?: { p75?: number | string } };
      cumulative_layout_shift?: { percentiles?: { p75?: number | string } };
      interaction_to_next_paint?: { percentiles?: { p75?: number | string } };
      experimental_time_to_first_byte?: {
        percentiles?: { p75?: number | string };
      };
    };
  };
}

function toNum(v: number | string | undefined): number | null {
  if (v === undefined || v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function queryCrux(
  apiKey: string,
  body: Record<string, string>
): Promise<CruxApiResponse | null> {
  const res = await fetch(`${CRUX_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return null;
  return (await res.json()) as CruxApiResponse;
}

export async function fetchCruxFieldData(
  targetUrl: string,
  device: "mobile" | "desktop"
): Promise<NonNullable<CwvTraceOutput["cruxFieldData"]> | null> {
  const apiKey = process.env.CRUX_API_KEY?.trim();
  if (!apiKey) return null;

  const formFactor = device === "mobile" ? "PHONE" : "DESKTOP";
  const origin = new URL(targetUrl).origin;

  let scope: "url" | "origin" = "url";
  let data = await queryCrux(apiKey, { url: targetUrl, formFactor });

  if (!data?.record?.metrics) {
    scope = "origin";
    data = await queryCrux(apiKey, { origin, formFactor });
  }

  const m = data?.record?.metrics;
  if (!m) return null;

  return {
    scope,
    formFactor,
    p75: {
      lcpMs: toNum(m.largest_contentful_paint?.percentiles?.p75),
      cls: toNum(m.cumulative_layout_shift?.percentiles?.p75),
      inpMs: toNum(m.interaction_to_next_paint?.percentiles?.p75),
      ttfbMs: toNum(m.experimental_time_to_first_byte?.percentiles?.p75),
    },
  };
}
