import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";

const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GSC_SCOPE_FULL = "https://www.googleapis.com/auth/webmasters";
const GSC_SCOPE_READONLY = "https://www.googleapis.com/auth/webmasters.readonly";

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  mode: "service-account" | "oauth2";
}

let cachedToken: CachedToken | null = null;

export function clearGscTokenCache(): void {
  cachedToken = null;
}

export function resolveGscSiteUrl(explicit?: string): string {
  const site = (explicit ?? process.env.GSC_SITE_URL ?? "").trim();
  if (!site) {
    throw new Error(
      "GSC siteUrl is required. Pass siteUrl or set GSC_SITE_URL (e.g., 'sc-domain:example.com' or 'https://example.com/')."
    );
  }
  return site;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function loadServiceAccountKey(): Promise<ServiceAccountKey | null> {
  const inline = process.env.GSC_SERVICE_ACCOUNT_JSON?.trim();
  if (inline) {
    const parsed = JSON.parse(inline) as ServiceAccountKey;
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error(
        "GSC_SERVICE_ACCOUNT_JSON is missing client_email or private_key."
      );
    }
    return parsed;
  }

  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (credPath) {
    const raw = await fs.readFile(credPath, "utf-8");
    const parsed = JSON.parse(raw) as ServiceAccountKey;
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error(
        `Service account file at ${credPath} is missing client_email or private_key.`
      );
    }
    return parsed;
  }

  return null;
}

export function createServiceAccountJwt(
  key: ServiceAccountKey,
  scope = GSC_SCOPE_FULL
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: key.client_email,
      scope,
      aud: key.token_uri || OAUTH_TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(key.private_key));
  return `${signingInput}.${signature}`;
}

export async function getGscAuthStatus(): Promise<{
  configured: boolean;
  mode: "service-account" | "oauth2" | "none";
  siteUrl: string | null;
  detail: string;
}> {
  const siteUrl = process.env.GSC_SITE_URL?.trim() || null;

  try {
    const sa = await loadServiceAccountKey();
    if (sa) {
      return {
        configured: true,
        mode: "service-account",
        siteUrl,
        detail: `Service Account (${sa.client_email}) configured${siteUrl ? ` for ${siteUrl}` : " (GSC_SITE_URL not set)"}.`,
      };
    }
  } catch (err) {
    return {
      configured: false,
      mode: "service-account",
      siteUrl,
      detail: `Service Account configuration error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const hasOauth = Boolean(
    process.env.GSC_CLIENT_ID &&
      process.env.GSC_CLIENT_SECRET &&
      process.env.GSC_REFRESH_TOKEN
  );
  if (hasOauth) {
    return {
      configured: true,
      mode: "oauth2",
      siteUrl,
      detail: `OAuth 2.0 refresh token configured${siteUrl ? ` for ${siteUrl}` : " (GSC_SITE_URL not set)"}.`,
    };
  }

  return {
    configured: false,
    mode: "none",
    siteUrl,
    detail:
      "GSC API not configured (optional; set GOOGLE_APPLICATION_CREDENTIALS/GSC_SERVICE_ACCOUNT_JSON or GSC_CLIENT_ID+SECRET+REFRESH_TOKEN).",
  };
}

export async function getGscAccessToken(
  readOnly = false,
  forceRefresh = false
): Promise<string> {
  if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.accessToken;
  }

  // Direct override useful for short-lived tests or external token brokers (skipped when forceRefresh=true)
  const direct = !forceRefresh ? process.env.GSC_ACCESS_TOKEN?.trim() : undefined;
  if (direct) {
    return direct;
  }

  const sa = await loadServiceAccountKey();
  if (sa) {
    const scope = readOnly ? GSC_SCOPE_READONLY : GSC_SCOPE_FULL;
    const assertion = createServiceAccountJwt(sa, scope);
    const res = await fetch(sa.token_uri || OAUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`GSC Service Account token exchange failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { access_token: string; expires_in?: number };
    cachedToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      mode: "service-account",
    };
    return cachedToken.accessToken;
  }

  const clientId = process.env.GSC_CLIENT_ID?.trim();
  const clientSecret = process.env.GSC_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GSC_REFRESH_TOKEN?.trim();

  if (clientId && clientSecret && refreshToken) {
    const res = await fetch(OAUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`GSC OAuth 2.0 refresh failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    const data = (await res.json()) as { access_token: string; expires_in?: number };
    cachedToken = {
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
      mode: "oauth2",
    };
    return cachedToken.accessToken;
  }

  throw new Error(
    "Google Search Console credentials not found. Set GOOGLE_APPLICATION_CREDENTIALS (Service Account) or GSC_CLIENT_ID + GSC_CLIENT_SECRET + GSC_REFRESH_TOKEN (OAuth 2.0), or run 'seo-web gsc login'."
  );
}

export function buildGscOAuthAuthorizeUrl(
  clientId: string,
  redirectUri = "http://localhost:8787/oauth/google/callback",
  state?: string
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: GSC_SCOPE_FULL,
  });
  if (state) {
    params.set("state", state);
  }
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function isLocalHttpRedirectUri(redirectUri: string): boolean {
  try {
    const parsed = new URL(redirectUri);
    return (
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderOAuthCallbackHtml(title: string, message: string, ok: boolean): string {
  const accent = ok ? "#16a34a" : "#dc2626";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 520px; margin: 64px auto; padding: 0 20px; color: #111827; }
    .card { border: 1px solid #e5e7eb; border-top: 4px solid ${accent}; border-radius: 8px; padding: 24px; background: #fff; }
    h1 { font-size: 18px; margin: 0 0 8px; color: ${accent}; }
    p { font-size: 14px; line-height: 1.5; margin: 0; color: #374151; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(message)}</p>
  </div>
</body>
</html>`;
}

export interface OAuthCallbackServerOptions {
  redirectUri?: string;
  expectedState?: string;
  timeoutMs?: number;
  onListening?: (actualRedirectUri: string) => void;
}

export function waitForGscOAuthCallback(
  options: OAuthCallbackServerOptions = {}
): Promise<{ code: string }> {
  const redirectUri = options.redirectUri ?? "http://localhost:8787/oauth/google/callback";
  const parsed = new URL(redirectUri);
  if (!isLocalHttpRedirectUri(redirectUri)) {
    return Promise.reject(
      new Error(`Redirect URI must be a local http:// URL, got: ${redirectUri}`)
    );
  }

  const requestedPort = parsed.port ? Number(parsed.port) : 80;
  const expectedPath = parsed.pathname || "/";
  const timeoutMs = options.timeoutMs ?? 120_000;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      server.close(() => fn());
      server.closeAllConnections?.();
    };

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? "/", `http://${parsed.host || "localhost"}`);
      if (reqUrl.pathname !== expectedPath) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" });
        res.end("Not Found");
        return;
      }

      const oauthError = reqUrl.searchParams.get("error");
      if (oauthError) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
        res.end(
          renderOAuthCallbackHtml(
            "Google Search Console Authorization Failed",
            `Google returned an error: ${oauthError}. You can close this tab and retry in your terminal.`,
            false
          )
        );
        finish(() => reject(new Error(`Google OAuth returned error: ${oauthError}`)));
        return;
      }

      const state = reqUrl.searchParams.get("state");
      if (options.expectedState && state !== options.expectedState) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
        res.end(
          renderOAuthCallbackHtml(
            "Invalid OAuth State",
            "The OAuth state parameter did not match. Please restart 'seo-web gsc login' in your terminal.",
            false
          )
        );
        finish(() => reject(new Error("OAuth state mismatch.")));
        return;
      }

      const code = reqUrl.searchParams.get("code")?.trim();
      if (!code) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
        res.end(
          renderOAuthCallbackHtml(
            "Missing Authorization Code",
            "No 'code' query parameter was found in the callback URL.",
            false
          )
        );
        finish(() => reject(new Error("Missing authorization code in OAuth callback.")));
        return;
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", Connection: "close" });
      res.end(
        renderOAuthCallbackHtml(
          "Authorization Successful",
          "Google Search Console access granted. You can close this tab and return to your terminal.",
          true
        )
      );
      finish(() => resolve({ code }));
    });

    server.on("error", (err) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      reject(err);
    });

    const listenHost = parsed.hostname === "127.0.0.1" ? "127.0.0.1" : undefined;
    server.listen(requestedPort, listenHost, () => {
      const addr = server.address() as AddressInfo | null;
      const actualPort = addr?.port ?? requestedPort;
      const actualUrl = new URL(redirectUri);
      actualUrl.port = String(actualPort);
      options.onListening?.(actualUrl.toString());
    });

    timer = setTimeout(() => {
      finish(() =>
        reject(
          new Error(
            `Timed out after ${Math.round(timeoutMs / 1000)}s waiting for Google OAuth callback on ${redirectUri}.`
          )
        )
      );
    }, timeoutMs);
  });
}

export async function exchangeGscOAuthCode(params: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri?: string;
}): Promise<{ accessToken: string; refreshToken: string | null }> {
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: params.clientId,
      client_secret: params.clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri ?? "http://localhost:8787/oauth/google/callback",
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`OAuth code exchange failed (${res.status}): ${txt.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
  };
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
  };
}
