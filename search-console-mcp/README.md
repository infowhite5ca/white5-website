# White5 Search Console (read-only companion MCP)
Independent Worker; never deploy over the existing White5 MCP or GBP Worker.
Uses only openid, email and https://www.googleapis.com/auth/webmasters.readonly.
Restricts authorized Google email (required) and White5 properties. No public data endpoints, write tools or shared tokens.
## Deployment
1. In the existing Google Cloud project with Search Console API enabled, create a separate Web application OAuth client. Authorized redirect URI: https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev/oauth/google/callback (verify the actual workers.dev subdomain first).
2. In Cloudflare create a NEW Worker named white5-search-console-mcp and a NEW KV namespace. Bind as OAUTH_KV (fill the namespace id in the local wrangler configuration if using CLI). Never reuse the existing service KV.
3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and ALLOWED_GOOGLE_EMAIL using Cloudflare secrets. Use the Google account with verified access to white5.ca in Search Console. Never commit credentials or paste into chat.
4. In this directory run `npm ci`, `npm test`, `npm run typecheck`, `npm audit`, `npm run dry-run`, then `npm run deploy` only after successful verification. Confirm endpoint hostname matches SERVICE_ORIGIN in src/server.ts.
5. Connect the independent MCP endpoint /mcp via an eligible ChatGPT custom connector, authenticate with Google, call gsc_list_properties and verify a White5 property; then query analytics, list sitemaps and inspect a known URL.
6. Verify existing White5 MCP separately. Do not disconnect it. This companion does not automatically add tools to the existing unified connector; its gateway source must be available before that can be done.
## Limits
Read-only API data; URL inspection is Google's indexed version, not live page or indexing request. Search analytics may omit anonymized queries and top-row limits apply. No Core Web Vitals API here. Use finalized dates; empty rows do not establish no traffic. 

## Deployed configuration (2026-12-15)

- Worker origin: `https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev` (account subdomain verified through Cloudflare API, deployed URL verified).
- MCP endpoint: `https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev/mcp`.
- Google callback: `https://white5-search-console-mcp.volodymyronufriichuk68.workers.dev/oauth/google/callback`.
- Google project: `concrete-zephyr-505300-g2`; separate Web application client: **White5 Search Console MCP**.
- KV namespace: `white5-search-console-mcp-oauth`, ID `6230882455034ce4938dc67bdbc1793c`, binding `OAUTH_KV`.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_GOOGLE_EMAIL` are encrypted Cloudflare Worker secrets. No credential values belong here.
- Owner restriction was verified against the signed-in Google account that can open `sc-domain:white5.ca`. Account changes require updating the secret and reconnecting.
- OAuth connector scope: `search:read`. Identity is verified through Google's userinfo endpoint. Unsupported Google permissions are rejected.
- S256 PKCE is required for MCP and Google authorization. Explicit client consent and a Secure, HttpOnly, SameSite browser cookie protect the authorization flow. OAuth props containing Google refresh tokens are encrypted by the provider library.
- Public health and discovery return configuration metadata only. `/mcp` returns HTTP 401 without authorization. Worker observability is disabled to avoid storing OAuth callback URLs.

Local gateway copies were found outside Git, but their correspondence to the newer deployed gateway was not established. No existing White5 Worker was deployed or modified; production modification timestamps were checked before and after provisioning this companion. Continue maintaining this companion independently until the gateway's authoritative source and release procedure are available.

## Connect in ChatGPT

In Plugins, choose **Add → Add custom MCP server**. Name it **White5 Search Console**, use the MCP endpoint above, and choose **OAuth**. Use automatic client registration; do not enter the Google client secret in ChatGPT. If default scopes are needed, use `search:read`.

Create the plugin, review the White5 client consent screen, then sign in with the authorized Google owner. Grant only identity/email and read-only Search Console access. Leave the existing White5 MCP and provider plugins connected.

Acceptance requires successful live MCP calls, not just opening the Search Console website:

1. `gsc_list_properties` must return a White5 property and its permission level.
2. `gsc_search_analytics` for an explicitly recorded finalized range must return real performance data. Use dimensions `query` and `page` in separate calls.
3. `gsc_compare_date_ranges` must return totals and changes for explicit current and previous ranges.
4. `gsc_list_sitemaps` must return actual submitted sitemap status (or a confirmed empty list).
5. `gsc_inspect_url` for `https://www.white5.ca/` must return Google's indexed URL result.

If Google denies the flow, check API enablement, client callback, consent screen audience/test users, and selected owner. Publishing status was verified as **In production**, External, on 2026-12-15. Google still displays a verification notice and a 100-user cap; this connector is restricted to the owner. Do not alter the existing shared project's audience or publishing status without evaluating effects on the other OAuth clients. The companion's own refresh grants expire after 90 days, so periodic reconnection is required.

## Weekly Local SEO reporting

Use explicit seven-day ranges in Search Console's Pacific date convention, ending at least three days before the report runs, and compare with the preceding seven days. Record dates and data availability in every report. Final data may lag further; missing rows are unavailable data, not zero.

Call `gsc_compare_date_ranges` for property totals, then `gsc_search_analytics` separately with `query`, `page`, `date`, `device`, and `country` as useful. Page through `rowLimit`/`startRow` when necessary (maximum 2,500 rows per call, offsets through 50,000); Google's top-row/anonymization limits still apply. Never calculate site totals by adding query rows. CTR is a fraction; the comparison tool also gives its percentage-point change. Lower average position is improvement. A percentage change from a zero baseline is null.

Include sitemap errors/warnings and indexed status of key landing pages. URL Inspection reads stored indexing status; it does not run a live test or request indexing. Search Console is organic website performance and does not replace Business Profile's local-pack data. No report schedule is created by deploying this Worker; schedule a report in an authorized automation environment after live MCP acceptance passes.

## Validation record

Dependency lockfile committed for reproducible installation. Five OAuth/account restriction tests, TypeScript validation, Wrangler dry-run packaging and deployment passed on 2026-12-15; full npm audit reported zero vulnerabilities. Live health/discovery passed and unauthenticated MCP was denied.

Google authorization completed successfully and **White5 Search Console** was connected as a separate personal ChatGPT plugin. Authenticated live MCP acceptance was run through ChatGPT on 2026-12-15:

- Property discovery returned `sc-domain:white5.ca` with `siteOwner` permission. The API token and exposed operations remain read-only despite the account's owner role.
- Query analytics returned 10 real rows and page analytics returned 7 real rows for 2026-12-01 through 2026-12-07.
- Date comparison returned actual ungrouped property metrics for that week and 2026-11-24 through 2026-11-30, including clicks, impressions, CTR, position and changes.
- Homepage URL Inspection returned `PASS`, `Submitted and indexed`, successful fetch, and matching user/Google canonical URLs.
- Sitemap listing successfully returned `{}`. The Search Console UI independently showed **0 submitted sitemaps** for this domain property, confirming the empty result. There is no submitted sitemap status to report for this property; do not confuse this with whether a sitemap file exists on the website. No sitemap was submitted.

The consent flow was also exercised in the real browser. It permits a missing/null Origin from privacy-preserving browsers while requiring the unpredictable authorization state to match the stored HttpOnly browser cookie; explicit foreign origins are rejected. Its CSP allows form navigation to Google's account service. Credentials and OAuth tokens were neither committed nor included in the acceptance report.
