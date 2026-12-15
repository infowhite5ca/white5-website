# White5 Search Console (read-only companion MCP)
Independent Worker; never deploy over the existing White5 MCP or GBP Worker.
Uses only openid, email and https://www.googleapis.com/auth/webmasters.readonly.
Restricts authorized Google email (required) and White5 properties. No public data endpoints, write tools or shared tokens.
## Deployment
1. In the existing Google Cloud project with Search Console API enabled, create a separate Web application OAuth client. Authorized redirect URI: https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev/oauth/google/callback (verify the actual workers.dev subdomain first).
2. In Cloudflare create a NEW Worker named white5-search-console-mcp and a NEW KV namespace. Bind as OAUTH_KV (fill the namespace id in the local wrangler configuration if using CLI). Never reuse the existing service KV.
3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and ALLOWED_GOOGLE_EMAIL using Cloudflare secrets. Use the Google account with verified access to white5.ca in Search Console. Never commit credentials or paste into chat.
4. In this directory run npm install, npm run typecheck, npm run dry-run, then npm run deploy only after successful verification. Confirm endpoint hostname matches SERVICE_ORIGIN in src/server.ts.
5. Connect the independent MCP endpoint /mcp via an eligible ChatGPT custom connector, authenticate with Google, call gsc_list_properties and verify a White5 property; then query analytics, list sitemaps and inspect a known URL.
6. Verify existing White5 MCP separately. Do not disconnect it. This companion does not automatically add tools to the existing unified connector; its gateway source must be available before that can be done.
## Limits
Read-only API data; URL inspection is Google's indexed version, not live page or indexing request. Search analytics may omit anonymized queries and top-row limits apply. No Core Web Vitals API here. Use finalized dates; empty rows do not establish no traffic. 
