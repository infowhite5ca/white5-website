import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { invokeMcp } from '../.wrangler/gateway-tests/internal-rpc.mjs';
import { handleGatewayAuthorization, gatewayIdentity } from '../.wrangler/gateway-tests/gateway-auth.mjs';

const origin = 'https://white5-mcp.volodymyronufriichuk68.workers.dev';
function oauthEnv() {
  const values = new Map(), writes = [];
  const kv = {
    get: async (key, type) => {
      const raw = values.get(key) ?? null;
      return (type === 'json' || type?.type === 'json') && raw !== null ? JSON.parse(raw) : raw;
    },
    put: async (key, value, options) => { values.set(key, value); writes.push({ key, options }); },
    delete: async (key) => { values.delete(key); },
  };
  return { values, writes, env: { OAUTH_KV: { get: async () => { throw new Error('Wrong namespace'); } }, GATEWAY_OAUTH_KV: kv, ZOHO_CLIENT_ID: 'test-zoho-client', ZOHO_CLIENT_SECRET: 'test-only-placeholder' } };
}
async function registeredRequest(env) {
  const registered = await handleGatewayAuthorization(new Request(origin + '/oauth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'ChatGPT regression test', redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }),
  }), env, {});
  assert.equal(registered.status, 201);
  const client = await registered.json();
  const url = new URL(origin + '/authorize');
  url.search = new URLSearchParams({ client_id: client.client_id, redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect', response_type: 'code', scope: 'white5:read white5:write', code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', resource: origin + '/mcp', state: 'test-state' }).toString();
  return url;
}

test('fresh ChatGPT authorization reaches consent and registration does not expire', async () => {
  const { env, writes } = oauthEnv();
  const url = await registeredRequest(env);
  const response = await handleGatewayAuthorization(new Request(url), env, {});
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<h1>Authorize White5<\/h1>/);
  assert.match(response.headers.get('set-cookie'), /Secure; HttpOnly; SameSite=Lax/);
  const registration = writes.find(write => write.key.startsWith('client:'));
  assert.equal(registration.options?.expirationTtl, undefined);
});

test('expired or unknown client returns a safe local error without redirecting', async () => {
  const { env } = oauthEnv();
  const url = await registeredRequest(env);
  url.searchParams.set('client_id', 'expired-or-unknown');
  url.searchParams.set('redirect_uri', 'https://attacker.example/callback');
  const response = await handleGatewayAuthorization(new Request(url), env, {});
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const html = await response.text();
  assert.match(html, /invalid_client/);
  assert.doesNotMatch(html, /attacker\.example/);
});

test('missing PKCE is returned only to the registered redirect with original state', async () => {
  const { env } = oauthEnv();
  const url = await registeredRequest(env);
  url.searchParams.delete('code_challenge');
  const response = await handleGatewayAuthorization(new Request(url), env, {});
  assert.equal(response.status, 302);
  const redirect = new URL(response.headers.get('location'));
  assert.equal(redirect.origin, 'https://chatgpt.com');
  assert.equal(redirect.searchParams.get('state'), 'test-state');
  assert.equal(redirect.searchParams.get('error'), 'invalid_request');
});

test('unregistered redirect is never followed', async () => {
  const { env } = oauthEnv();
  const url = await registeredRequest(env);
  url.searchParams.set('redirect_uri', 'https://attacker.example/callback');
  const response = await handleGatewayAuthorization(new Request(url), env, {});
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('location'), null);
});

test('consent carries the validated request through to the correct Zoho callback', async () => {
  const { env, values } = oauthEnv();
  const url = await registeredRequest(env);
  const page = await handleGatewayAuthorization(new Request(url), env, {});
  const html = await page.text();
  const nonce = html.match(/name="consent_nonce" value="([^"]+)"/)[1];
  const response = await handleGatewayAuthorization(new Request(origin + '/authorize', {
    method: 'POST', headers: { origin, cookie: page.headers.get('set-cookie').split(';')[0] },
    body: new URLSearchParams({ consent_nonce: nonce, decision: 'approve' }),
  }), env, {});
  assert.equal(response.status, 302);
  const redirect = new URL(response.headers.get('location'));
  assert.equal(redirect.origin, 'https://accounts.zohocloud.ca');
  assert.equal(redirect.searchParams.get('redirect_uri'), 'https://white5-zoho-mail-mcp.volodymyronufriichuk68.workers.dev/oauth/zoho/callback');
  assert.ok(values.has('zoho-state:' + redirect.searchParams.get('state')));
  assert.equal(values.has('gateway-consent:' + nonce), false);
});

test('malformed consent cookies return a client error rather than throwing', async () => {
  const { env } = oauthEnv();
  const response = await handleGatewayAuthorization(new Request(origin + '/authorize', {
    method: 'POST', headers: { origin, cookie: '__Host-white5_consent=%invalid' },
    body: new URLSearchParams({ consent_nonce: crypto.randomUUID(), decision: 'approve' }),
  }), env, {});
  assert.equal(response.status, 400);
});

test('KV outage is reported as temporary unavailability, without private error text', async () => {
  const { env } = oauthEnv();
  const url = await registeredRequest(env);
  env.GATEWAY_OAUTH_KV.get = async () => { throw new Error('private infrastructure detail'); };
  const response = await handleGatewayAuthorization(new Request(url), env, {});
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /private infrastructure detail/);
});

test('internal RPC waits for asynchronous tool results before closing transports', async () => {
  const server = new McpServer({ name: 'gateway-regression', version: '1' });
  let completed = false;
  server.registerTool('read_probe', { inputSchema: z.object({}) }, async () => {
    await delay(25);
    completed = true;
    return { content: [{ type: 'text', text: 'completed' }] };
  });
  const result = await invokeMcp(server, { method: 'tools/call', name: 'read_probe', arguments: {} });
  assert.equal(completed, true);
  assert.equal(result.content[0].text, 'completed');
});

test('internal RPC returns the registered tool catalog', async () => {
  const server = new McpServer({ name: 'gateway-regression', version: '1' });
  server.registerTool('read_probe', { inputSchema: z.object({}) }, async () => ({ content: [] }));
  const result = await invokeMcp(server, { method: 'tools/list' });
  assert.deepEqual(result.tools.map(tool => tool.name), ['read_probe']);
});

test('gateway keeps registration in its original isolated KV namespace', async () => {
  const writes = [];
  const localKv = { get: async () => null, put: async () => { throw new Error('Wrong OAuth namespace'); } };
  const gatewayKv = { get: async () => null, put: async (key) => { writes.push(key); } };
  const response = await handleGatewayAuthorization(new Request('https://white5-mcp.volodymyronufriichuk68.workers.dev/oauth/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'contract-test', redirect_uris: ['http://127.0.0.1:8765/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code'], response_types: ['code'] }),
  }), { OAUTH_KV: localKv, GATEWAY_OAUTH_KV: gatewayKv }, {});
  assert.equal(response.status, 201);
  assert.ok(writes.some(key => key.startsWith('client:')));
});

test('discovery advertises the canonical White5 resource and scopes', async () => {
  const env = { OAUTH_KV: {}, GATEWAY_OAUTH_KV: { get: async () => null } };
  const response = await handleGatewayAuthorization(new Request('https://white5-mcp.volodymyronufriichuk68.workers.dev/.well-known/oauth-authorization-server'), env, {});
  assert.equal(response.status, 200);
  const metadata = await response.json();
  assert.equal(metadata.issuer, 'https://white5-mcp.volodymyronufriichuk68.workers.dev');
  assert.ok(metadata.scopes_supported.includes('white5:read'));
  assert.ok(metadata.scopes_supported.includes('white5:write'));
});

test('gateway rejects foreign origins and unauthenticated callers', async () => {
  const env = { OAUTH_KV: {}, GATEWAY_OAUTH_KV: { get: async () => null } };
  const foreign = await handleGatewayAuthorization(new Request('https://example.com/oauth/register'), env, {});
  assert.equal(foreign.status, 400);
  const unauthenticated = await handleGatewayAuthorization(new Request('https://white5-mcp.volodymyronufriichuk68.workers.dev/mcp'), env, {});
  assert.equal(unauthenticated.status, 401);
  await assert.rejects(gatewayIdentity(env, 'invalid-token'));
});
