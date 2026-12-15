# Historical standalone Zoho Mail MCP snapshot — do not deploy

This directory contains the old **0.1.0 standalone source**, not the current
production implementation. Its deployment manifest and Wrangler deployment/dev
scripts have been removed to prevent overwriting the required live Zoho provider.
Source history is retained for reference; no credentials, tokens, grants or KV
namespaces were removed.

## Current production dependency

The live `white5-zoho-mail-mcp` Worker is **required** by unified `white5-mcp`.
The production `ZOHO` service binding targets its named `White5Service` RPC
entrypoint. That Worker implements mailbox tools, real attachments, gateway
bearer-token validation and gateway OAuth using `GATEWAY_OAUTH_KV`.

Production was audited on 2026-12-15 as Zoho provider **0.5.1** and unified gateway
**1.4.0**. The deployed artifact exports `White5Service`; this historical source
and its former `src/server.ts` entrypoint do not contain that implementation.
Deploying this snapshot would remove capabilities used by the unified app.

The obsolete Cloudflare Workers Builds connection from repository root `/` was
disconnected. This removed the failing automatic deployment/check wiring, not the
Worker. Do not reconnect it to this snapshot or create a replacement production
Worker from these files.

## Preserve authorization and integrations

- Retain both `OAUTH_KV` and `GATEWAY_OAUTH_KV` and their contents.
- Retain existing Zoho OAuth client credentials and mailbox authorization.
- Retain `/oauth/zoho/callback`: it also dispatches unified gateway authorizations.
- Retain the `ZOHO` binding and `White5Service` entrypoint.
- Retain Square ICS attachment interoperability and confirmation requirements.
- Keep the website's separately configured Zoho credentials and lead-mail APIs intact.

Future provider releases require authoritative current source, gateway/attachment
regression tests, a reviewed deployment manifest matching the live bindings, and
an explicit release plan. See [dependency audit](../docs/zoho-dependency-audit.md).
