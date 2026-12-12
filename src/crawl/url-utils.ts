const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
]);

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (compatible; SeoCheckMcpBot/1.6; +https://github.com/seo-web-mcp)";

export const DEFAULT_MAX_HTML_BYTES = 512 * 1024; // 512KB safety cap

/**
 * Normalizes user-supplied URLs forgivingly so skills and CLI accept bare domains
 * or minor protocol typos:
 * - "ecocoir.vn" -> "https://ecocoir.vn"
 * - "https:ecocoir.vn" -> "https://ecocoir.vn"
 * - "localhost:3000" -> "http://localhost:3000"
 * - "127.0.0.1:8000/blog" -> "http://127.0.0.1:8000/blog"
 */
export function normalizeTargetUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return trimmed;

  // Fix missing slashes after http: or https: (e.g. "https:ecocoir.vn" or "https:/ecocoir.vn")
  let candidate = trimmed.replace(/^(https?):\/*(?!\/\/)/i, "$1://");

  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    const lower = candidate.toLowerCase();
    const isLocal =
      lower.startsWith("localhost") ||
      lower.startsWith("127.0.0.1") ||
      lower.startsWith("[::1]") ||
      lower.startsWith("0.0.0.0");
    candidate = `${isLocal ? "http" : "https"}://${candidate}`;
  }

  return candidate;
}

export function isLocalUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export function normalizeUrlForGraph(
  rawUrl: string,
  baseUrl?: string
): string | null {
  try {
    const parsed = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    parsed.hash = "";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (
        key.toLowerCase().startsWith("utm_") ||
        TRACKING_PARAMS.has(key.toLowerCase())
      ) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();

    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }

    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSameOrigin(urlA: string, origin: string): boolean {
  try {
    return new URL(urlA).origin === origin;
  } catch {
    return false;
  }
}

/**
 * Streams response text up to maxBytes and cancels the remainder immediately,
 * preventing multi-MB HTML payloads from spiking RAM or stalling HTML parsing.
 */
export async function readBoundedText(
  res: Response,
  maxBytes = DEFAULT_MAX_HTML_BYTES
): Promise<{ text: string; truncated: boolean }> {
  if (!res.body) {
    const full = await res.text();
    if (Buffer.byteLength(full, "utf-8") <= maxBytes) {
      return { text: full, truncated: false };
    }
    return { text: full.slice(0, maxBytes), truncated: true };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const chunks: string[] = [];
  let received = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      if (received + value.byteLength > maxBytes) {
        const remaining = Math.max(0, maxBytes - received);
        if (remaining > 0) {
          chunks.push(decoder.decode(value.subarray(0, remaining), { stream: false }));
        }
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }

      received += value.byteLength;
      chunks.push(decoder.decode(value, { stream: true }));
    }
    if (!truncated) {
      chunks.push(decoder.decode());
    }
  } finally {
    reader.releaseLock();
  }

  return { text: chunks.join(""), truncated };
}

export interface RedirectHop {
  url: string;
  status: number;
}

export interface SecurityHeadersSnapshot {
  strictTransportSecurity: string | null;
  contentSecurityPolicy: string | null;
  xFrameOptions: string | null;
  xContentTypeOptions: string | null;
  referrerPolicy: string | null;
}

export interface FetchTraceResult {
  startUrl: string;
  finalUrl: string | null;
  finalStatus: number | null;
  hops: RedirectHop[];
  loopDetected: boolean;
  maxHopsExceeded: boolean;
  contentType: string;
  xRobotsTag: string;
  securityHeaders: SecurityHeadersSnapshot;
  html: string | null;
  htmlTruncated?: boolean;
  error?: string;
}

const EMPTY_SECURITY_HEADERS: SecurityHeadersSnapshot = {
  strictTransportSecurity: null,
  contentSecurityPolicy: null,
  xFrameOptions: null,
  xContentTypeOptions: null,
  referrerPolicy: null,
};

export async function fetchWithRedirectTrace(
  startUrl: string,
  options: {
    maxRedirects?: number;
    timeoutMs?: number;
    userAgent?: string;
    maxHtmlBytes?: number;
  } = {}
): Promise<FetchTraceResult> {
  const maxRedirects = options.maxRedirects ?? 10;
  const timeoutMs = options.timeoutMs ?? 12_000;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const maxHtmlBytes = options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES;

  const hops: RedirectHop[] = [];
  const visitedInChain = new Set<string>();
  let currentUrl = startUrl;

  for (let i = 0; i <= maxRedirects; i++) {
    if (visitedInChain.has(currentUrl)) {
      return {
        startUrl,
        finalUrl: currentUrl,
        finalStatus: null,
        hops,
        loopDetected: true,
        maxHopsExceeded: false,
        contentType: "",
        xRobotsTag: "",
        securityHeaders: EMPTY_SECURITY_HEADERS,
        html: null,
      };
    }
    visitedInChain.add(currentUrl);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent": userAgent,
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      return {
        startUrl,
        finalUrl: currentUrl,
        finalStatus: null,
        hops,
        loopDetected: false,
        maxHopsExceeded: false,
        contentType: "",
        xRobotsTag: "",
        securityHeaders: EMPTY_SECURITY_HEADERS,
        html: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const location = res.headers.get("location");
    if (REDIRECT_STATUSES.has(res.status) && location) {
      await res.body?.cancel().catch(() => undefined);
      hops.push({ url: currentUrl, status: res.status });
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        return {
          startUrl,
          finalUrl: null,
          finalStatus: res.status,
          hops,
          loopDetected: false,
          maxHopsExceeded: false,
          contentType: "",
          xRobotsTag: "",
          securityHeaders: EMPTY_SECURITY_HEADERS,
          html: null,
          error: `Invalid redirect Location header: ${location}`,
        };
      }
      continue;
    }

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    const xRobotsTag = (res.headers.get("x-robots-tag") ?? "").toLowerCase();
    const securityHeaders: SecurityHeadersSnapshot = {
      strictTransportSecurity: res.headers.get("strict-transport-security"),
      contentSecurityPolicy: res.headers.get("content-security-policy"),
      xFrameOptions: res.headers.get("x-frame-options"),
      xContentTypeOptions: res.headers.get("x-content-type-options"),
      referrerPolicy: res.headers.get("referrer-policy"),
    };
    const isHtml =
      contentType.includes("text/html") ||
      contentType.includes("application/xhtml+xml");

    let html: string | null = null;
    let htmlTruncated = false;
    if (res.status >= 200 && res.status < 300 && isHtml) {
      const bounded = await readBoundedText(res, maxHtmlBytes);
      html = bounded.text;
      htmlTruncated = bounded.truncated;
    } else {
      await res.body?.cancel().catch(() => undefined);
    }

    return {
      startUrl,
      finalUrl: currentUrl,
      finalStatus: res.status,
      hops,
      loopDetected: false,
      maxHopsExceeded: false,
      contentType,
      xRobotsTag,
      securityHeaders,
      html,
      ...(htmlTruncated ? { htmlTruncated } : {}),
    };
  }

  return {
    startUrl,
    finalUrl: null,
    finalStatus: null,
    hops,
    loopDetected: false,
    maxHopsExceeded: true,
    contentType: "",
    xRobotsTag: "",
    securityHeaders: EMPTY_SECURITY_HEADERS,
    html: null,
  };
}
