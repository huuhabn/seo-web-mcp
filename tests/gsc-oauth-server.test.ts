import { describe, expect, it } from "vitest";
import {
  buildGscOAuthAuthorizeUrl,
  isLocalHttpRedirectUri,
  waitForGscOAuthCallback,
} from "../src/gsc/auth.js";

describe("GSC OAuth local callback server", () => {
  it("detects local HTTP redirect URIs accurately", () => {
    expect(isLocalHttpRedirectUri("http://localhost:8787/oauth/google/callback")).toBe(true);
    expect(isLocalHttpRedirectUri("http://127.0.0.1:8787/callback")).toBe(true);
    expect(isLocalHttpRedirectUri("https://localhost:8787/callback")).toBe(false);
    expect(isLocalHttpRedirectUri("https://example.com/callback")).toBe(false);
    expect(isLocalHttpRedirectUri("not-a-url")).toBe(false);
  });

  it("includes state parameter in OAuth authorize URL when provided", () => {
    const url = new URL(
      buildGscOAuthAuthorizeUrl("client-123", "http://localhost:8787/oauth/google/callback", "state-xyz")
    );
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("state")).toBe("state-xyz");
  });

  it("receives authorization code from local callback request", async () => {
    let listeningUri = "";
    const callbackPromise = waitForGscOAuthCallback({
      redirectUri: "http://127.0.0.1:0/oauth/google/callback",
      expectedState: "abc123",
      timeoutMs: 5_000,
      onListening: (uri) => {
        listeningUri = uri;
        void fetch(`${uri}?code=4%2Ftest-code&state=abc123`).then(async (res) => {
          expect(res.status).toBe(200);
          const html = await res.text();
          expect(html).toContain("Authorization Successful");
        });
      },
    });

    const result = await callbackPromise;
    expect(listeningUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth\/google\/callback$/);
    expect(result.code).toBe("4/test-code");
  });

  it("rejects when OAuth state mismatches", async () => {
    const callbackPromise = waitForGscOAuthCallback({
      redirectUri: "http://127.0.0.1:0/oauth/google/callback",
      expectedState: "expected-state",
      timeoutMs: 5_000,
      onListening: (uri) => {
        void fetch(`${uri}?code=4%2Ftest-code&state=wrong-state`);
      },
    });

    await expect(callbackPromise).rejects.toThrow("OAuth state mismatch.");
  });

  it("rejects when Google returns an OAuth error", async () => {
    const callbackPromise = waitForGscOAuthCallback({
      redirectUri: "http://127.0.0.1:0/oauth/google/callback",
      timeoutMs: 5_000,
      onListening: (uri) => {
        void fetch(`${uri}?error=access_denied`);
      },
    });

    await expect(callbackPromise).rejects.toThrow("Google OAuth returned error: access_denied");
  });

  it("times out if no callback is received", async () => {
    await expect(
      waitForGscOAuthCallback({
        redirectUri: "http://127.0.0.1:0/oauth/google/callback",
        timeoutMs: 50,
      })
    ).rejects.toThrow("Timed out");
  });
});
