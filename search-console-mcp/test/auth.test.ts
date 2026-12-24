import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@cloudflare/workers-oauth-provider", () => ({AuthorizationError: class AuthorizationError extends Error {}}));
import { authHandler } from "../src/google-auth-handler";
import { GOOGLE_SCOPES, identifyGoogleUser, type ConnectorEnv } from "../src/google-client";

const origin = "https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev";
function setup() {
  const values = new Map<string,string>();
  const env = {
    GOOGLE_CLIENT_ID:"test-client",GOOGLE_CLIENT_SECRET:"test-secret",ALLOWED_GOOGLE_EMAIL:"owner@example.com",
    OAUTH_KV:{get:vi.fn(async(k:string)=>values.get(k)||null),put:vi.fn(async(k:string,v:string)=>{values.set(k,v)}),delete:vi.fn(async(k:string)=>{values.delete(k)})},
    OAUTH_PROVIDER:{parseAuthRequest:vi.fn(async()=>({clientId:"mcp-client",redirectUri:"https://chatgpt.com/connector/oauth/callback",scope:["search:read"],codeChallenge:"challenge",codeChallengeMethod:"S256"})),lookupClient:vi.fn(async()=>({clientName:'Test <client>'}))}
  };
  const fetch = (path:string,init?:RequestInit)=>authHandler.fetch!(new Request(origin+path,init),env as unknown as ConnectorEnv,{} as ExecutionContext) as Promise<Response>;
  return {env,values,fetch};
}
afterEach(()=>vi.unstubAllGlobals());
describe("private read-only authorization",()=>{
  it("fails closed without configured owner",async()=>{
    const {env,fetch}=setup();env.ALLOWED_GOOGLE_EMAIL="";
    expect((await fetch('/authorize')).status).toBe(503);
  });
  it("requires S256 PKCE before storing authorization",async()=>{
    const {env,fetch,values}=setup();env.OAUTH_PROVIDER.parseAuthRequest.mockResolvedValueOnce({clientId:"mcp-client",redirectUri:"https://chatgpt.com/connector/oauth/callback",scope:[],codeChallenge:"",codeChallengeMethod:"plain"});
    expect((await fetch('/authorize')).status).toBe(400);expect(values.size).toBe(0);
  });
  it("shows escaped client consent and binds Google flow to the browser",async()=>{
    const {fetch,values}=setup();const response=await fetch('/authorize');
    expect(await response.text()).toContain('Test &lt;client&gt;');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    const cookie=response.headers.get('set-cookie')!.split(';')[0];
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    const state=[...values.keys()][0].slice('google-state:'.length);
    const body=new URLSearchParams({state});
    expect((await fetch('/consent',{method:'POST',headers:{origin},body})).status).toBe(403);
    expect((await fetch('/consent',{method:'POST',headers:{origin:'https://evil.example',cookie},body})).status).toBe(403);
    const google=await fetch('/consent',{method:'POST',headers:{origin,cookie},body});
    const url=new URL(google.headers.get('location')!);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('scope')).toBe(GOOGLE_SCOPES.join(' '));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toHaveLength(43);
    expect(url.searchParams.get('redirect_uri')).toBe(origin+'/oauth/google/callback');
    expect((await fetch('/consent',{method:'POST',headers:{origin:'null',cookie},body})).status).toBe(302);
    expect((await fetch('/oauth/google/callback?state='+state+'&code=unused')).status).toBe(403);
    expect(values.size).toBe(1);
  });
  it("rejects a verified but unauthorized Google account",async()=>{
    const {env}=setup();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({email:'other@example.com',sub:'123',email_verified:true})));
    await expect(identifyGoogleUser(env as unknown as ConnectorEnv,'fake-token')).rejects.toThrow('not authorized');
  });
  it("rejects an unverified Google account",async()=>{
    const {env}=setup();vi.stubGlobal('fetch',vi.fn(async()=>Response.json({email:'owner@example.com',sub:'123',email_verified:false})));
    await expect(identifyGoogleUser(env as unknown as ConnectorEnv,'fake-token')).rejects.toThrow('could not be verified');
  });
});
