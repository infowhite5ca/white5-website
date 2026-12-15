import { AuthorizationError, type AuthRequest } from "@cloudflare/workers-oauth-provider";
import { type ConnectorEnv, exchangeAuthorizationCode, GOOGLE_SCOPES, identifyGoogleUser } from "./google-client";

const STATE_TTL = 10 * 60;
const CONNECTOR_SCOPES = ["search:read"];
interface StoredAuthorization { request: AuthRequest; createdAt: number; browserNonce: string; verifier: string }
const COOKIE = "__Host-white5-gsc";
function nonce(request: Request) {
  return request.headers.get("cookie")?.split(";").map(v => v.trim()).find(v => v.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
}
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!)); }
function page(body: string, cookie?: string) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><title>White5 Search Console</title><body>${body}</body></html>`, {headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","content-security-policy":"default-src 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'","referrer-policy":"same-origin",...(cookie ? {"set-cookie":cookie} : {})}});
}

function callbackUri(request: Request): string {
  return `${new URL(request.url).origin}/oauth/google/callback`;
}

function oauthError(error: AuthorizationError): Response {
  if (!error.redirectUri) return new Response(error.description, { status: 400 });
  const url = new URL(error.redirectUri);
  url.searchParams.set("error", error.code);
  url.searchParams.set("error_description", error.description);
  if (error.state) url.searchParams.set("state", error.state);
  return Response.redirect(url, 302);
}

function redirectError(request: AuthRequest, description: string): Response {
  const url = new URL(request.redirectUri);
  url.searchParams.set("error", "access_denied");
  url.searchParams.set("error_description", description.slice(0, 500));
  if (request.state) url.searchParams.set("state", request.state);
  return Response.redirect(url, 302);
}

async function begin(request: Request, env: ConnectorEnv): Promise<Response> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.ALLOWED_GOOGLE_EMAIL) return new Response("Google OAuth credentials are not configured.", { status: 503 });
  let authRequest: AuthRequest;
  try { authRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request); }
  catch (error) { if (error instanceof AuthorizationError) return oauthError(error); throw error; }
  const client = await env.OAUTH_PROVIDER.lookupClient(authRequest.clientId);
  if (!client) return new Response("Unknown OAuth client.", { status: 400 });
  if (!authRequest.codeChallenge || authRequest.codeChallengeMethod !== "S256") return new Response("S256 PKCE is required.", {status:400});
  const state = crypto.randomUUID();
  const browserNonce = crypto.randomUUID();
  const verifier = crypto.randomUUID() + crypto.randomUUID();
  await env.OAUTH_KV.put(`google-state:${state}`, JSON.stringify({ request: authRequest, createdAt: Date.now(), browserNonce, verifier } satisfies StoredAuthorization), { expirationTtl: STATE_TTL });
  return page(`<h1>White5 Search Console</h1><p>Allow ${escapeHtml(client.clientName || authRequest.clientId)} to read White5 search performance, sitemap status and indexed URL status?</p><p>Client redirect: ${escapeHtml(authRequest.redirectUri)}</p><p>Only the authorized owner's Google account and White5 properties are permitted.</p><form method="post" action="/consent"><input type="hidden" name="state" value="${state}"><button>Continue to Google</button></form>`, `${COOKIE}=${browserNonce}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=${STATE_TTL}`);
}

async function consent(request: Request, env: ConnectorEnv): Promise<Response> {
  const origin = request.headers.get("origin");
  // Privacy-preserving browsers may omit Origin or send null. The random,
  // server-stored state must still match the HttpOnly browser cookie below.
  if (origin && origin !== "null" && origin !== new URL(request.url).origin) return new Response("Invalid origin.", {status:403});
  const form = await request.formData();
  const state = String(form.get("state") || "");
  const raw = await env.OAUTH_KV.get(`google-state:${state}`);
  if (!raw) return new Response("Authorization expired.", {status:400});
  const stored = JSON.parse(raw) as StoredAuthorization;
  if (!nonce(request) || nonce(request) !== stored.browserNonce) return new Response("Browser session mismatch.", {status:403});
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", callbackUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", state);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stored.verifier));
  url.searchParams.set("code_challenge", btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/, ""));
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("login_hint", env.ALLOWED_GOOGLE_EMAIL);
  return Response.redirect(url, 302);
}

async function finish(request: Request, env: ConnectorEnv): Promise<Response> {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const raw = state ? await env.OAUTH_KV.get(`google-state:${state}`) : null;
  if (!raw) return new Response("Authorization request expired or was already used.", { status: 400 });
  const stored = JSON.parse(raw) as StoredAuthorization;
  if (!nonce(request) || nonce(request) !== stored.browserNonce) return new Response("Browser session mismatch.", {status:403});
  await env.OAUTH_KV.delete(`google-state:${state}`);
  if (Date.now() - stored.createdAt > STATE_TTL * 1000) return redirectError(stored.request, "Authorization request expired.");
  if (url.searchParams.get("error")) return redirectError(stored.request, url.searchParams.get("error_description") || "Google access was not granted.");
  try {
    const tokens = await exchangeAuthorizationCode(env, url.searchParams.get("code") || "", callbackUri(request), stored.verifier);
    const user = await identifyGoogleUser(env, tokens.accessToken);
    const client = await env.OAUTH_PROVIDER.lookupClient(stored.request.clientId);
    if (!client) return new Response("OAuth client is no longer registered.", { status: 400 });
    const requested = stored.request.scope.length ? stored.request.scope : CONNECTOR_SCOPES;
    const scopes = requested.filter((scope) => CONNECTOR_SCOPES.includes(scope));
    if (!scopes.length) return redirectError(stored.request, "No supported connector scope was requested.");
    const props = { userId: `google-${user.subject}`, email: user.email, refreshToken: tokens.refreshToken, scopes };
    const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
      request: stored.request,
      userId: props.userId,
      metadata: { clientName: client.clientName || "MCP client", googleEmail: user.email },
      scope: scopes,
      props,
    });
    return Response.redirect(redirectTo, 302);
  } catch (error) {
    return redirectError(stored.request, "Google authorization failed. Check the allowed account and grant read-only Search Console access.");
  }
}

export const authHandler: ExportedHandler<ConnectorEnv> = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/authorize") return begin(request, env);
    if (request.method === "POST" && url.pathname === "/consent") return consent(request, env);
    if (request.method === "GET" && url.pathname === "/oauth/google/callback") return finish(request, env);
    if (request.method === "GET" && url.pathname === "/") return Response.json({
      ok: true,
      service: "White5 Search Console MCP",
      version: "0.1.0",
      endpoint: "/mcp",
      googleCallback: "/oauth/google/callback",
    }, { headers: { "cache-control": "no-store" } });
    return new Response("Not found", { status: 404 });
  },
};
