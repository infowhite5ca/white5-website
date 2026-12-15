# Zoho provider dependency audit — 2026-12-15

## Decision

**Keep `white5-zoho-mail-mcp`. It is a required provider and authorization service
for unified `white5-mcp`, despite retaining its historical standalone name.**
Only the obsolete Git-based build connection and historical snapshot deployment
configuration were retired. No live Worker, public endpoint, OAuth client,
credential, token, service binding, grant or KV namespace was removed.

```mermaid
flowchart LR
  ChatGPT --> Gateway[white5-mcp]
  Gateway -->|ZOHO / White5Service: authorize and rpc| Zoho[white5-zoho-mail-mcp]
  Gateway -->|SQUARE / White5Service| Square[white5-square-mcp]
  Zoho --> GatewayKV[GATEWAY_OAUTH_KV]
  Zoho --> LegacyKV[OAUTH_KV]
  Zoho --> ZohoAPI[Zoho Mail API and account OAuth]
  Square -->|ICS attachment metadata via gateway| Zoho
  Website[Website Pages Worker] -->|separate website credentials| ZohoAPI
```

The ICS arrow describes application data passed through the gateway, not a
direct service binding between Square and Zoho.

## Live configuration and code evidence

- Enumerated all nine account Workers and their service/KV bindings. The live
  `white5-mcp` `ZOHO` binding targets `white5-zoho-mail-mcp`, entrypoint
  `White5Service`. The gateway also binds Square, Google Ads, Meta Ads and GBP.
- Downloaded the actual deployed gateway, Zoho and Square bundles for local
  read-only inspection. The live versions identify as gateway 1.4.0 and Zoho 0.5.1.
- The gateway calls `env.ZOHO.authorize(...)` to validate bearer authorization
  and forwards OAuth routes to that service. Provider RPC executes Zoho tools
  with the identity recovered from the gateway grant. Removing Zoho would break
  authorization as well as mail operations.
- Zoho exports `White5Service`, `createServer`, and its OAuth handler. The service
  checks gateway tokens, invokes the mail server and sanitizes returned secrets.
- `GATEWAY_OAUTH_KV` holds separate unified gateway authorizations. `OAUTH_KV`
  supports the standalone OAuth flow. Neither store or any of its data was changed.
- Zoho runtime retains `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`,
  `ALLOWED_ZOHO_EMAIL` and `SERVICE_ORIGIN`. Secret values were not retrieved.
- The website's Pages configuration independently contains its own Zoho client
  and refresh-token secret bindings for lead email. It does not service-bind to
  the Zoho MCP Worker. Its mail APIs and credentials remain unchanged.

## OAuth and endpoint audit

The gateway exposes OAuth discovery with `white5:read` and `white5:write` and
delegates authorization to the Zoho provider. The standalone provider exposes
`mail:read` and `mail:write`. Both advertise authorization-code/refresh-token
flows and S256 PKCE. Both unauthenticated `/mcp` endpoints returned HTTP 401.

The Zoho redirect remains:

`https://white5-zoho-mail-mcp.volodymyronufriichuk68.workers.dev/oauth/zoho/callback`

Deployed code dispatches recognized gateway OAuth states to `GATEWAY_OAUTH_KV`
and otherwise retains the standalone flow. Disabling this callback or revoking
the underlying Zoho client would break unified reauthorization. No new OAuth
grant, credential rotation or consent-scope change was performed.

Zoho's root health response identifies 15 tools, version 0.5.1. Its `/health`
path returns 404; this is not a service failure. Unified `/health` reports Zoho
configured but requires bearer authorization for a live mailbox check. That
authenticated check was performed through the existing connected White5 tools.

The current ChatGPT installed-app list includes **White5 MCP**, Square and Search
Console; a separate White5 Zoho Mail connection is not installed in this profile.
That does not prove the standalone public OAuth route has no other clients, so
its routes and stored authorizations were retained.

## Attachment and Square preservation checks

- Authenticated `list_email_folders` through **White5 MCP** successfully returned
  the allowed `info@white5.ca` mailbox and its folders using existing authorization.
- Unified Square connection check succeeded and returned active merchant/location
  information.
- The provider catalog still exposes Zoho draft/send/reply attachment tools and
  Square's `generate_calendar_ics` read-only operation.
- Generated a synthetic America/Edmonton ICS event through Square, obtaining its
  `calendar.ics` Base64 attachment object. Passed that object unchanged to unified
  `send_email_with_attachments` with `confirmed:false`. The gateway returned
  `preview:true`, `sent:false` and `calendar.ics`.
- Deployed Zoho code still contains attachment upload/send handling and its RPC
  entrypoint. No mail send, draft creation, attachment upload, customer booking or
  customer message was performed. Preview/source checks do not claim that a new
  production attachment was uploaded or delivered in this audit.

## Cleanup performed

1. Disconnected the Zoho Worker's obsolete Cloudflare Git repository build
   connection to `infowhite5ca/white5-website`. It had attempted Workers deployments
   from repository root `/`, where no Worker entrypoint/configuration exists.
   Dashboard verification showed the disconnected Git provider choices afterward.
   The website's separate Pages/Git connection is retained.
2. Removed `zoho-mail-mcp/wrangler.jsonc` and its dev/deploy/dry-run/type-generation
   npm scripts. That directory is the obsolete 0.1.0 source snapshot, lacks the
   gateway RPC implementation and must not overwrite production 0.5.1. Historical
   source and type checking remain available; its README now explains the boundary.
3. Retained build credentials/tokens, all runtime secrets, KV namespaces, service
   bindings, OAuth clients, public endpoints and production Worker versions.

Future provider deployments require the authoritative current source and a
reviewed manifest that preserves gateway authorization and attachment behavior.
Do not make the former check green by pointing it at the historical source.

## Release verification

The website SEO changes and this deployment cleanup are released through PR #24.
All existing 16 mocked website lead-form tests pass. The Pages SEO validator
checks nine canonical pages, sitemap/robots, generated/static links and anchors,
true missing-page responses, utility noindex and legacy query-preserving
redirects. Production verification and final commit are recorded with the final
deployment report. Live gateway/provider code hashes and bindings are compared
before/after cleanup to verify that the website release did not replace them.
