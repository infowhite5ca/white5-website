# white5-website
White5 window cleaning, gutter cleaning and power washing website

## SEO validation

This is a static Cloudflare Pages website with an existing `_worker.js`. Keep the
Pages deployment and existing business-service handlers intact.

Before merging website changes:

1. Run `node --test tests/*.test.mjs` for lead-form regression coverage (all provider requests are mocked).
2. Start a local Pages preview with `wrangler pages dev .` using a supported Wrangler installation; do not bind production secrets or services for these checks.
3. Run `python scripts/validate_seo.py http://127.0.0.1:8788` (Python standard library only).
4. Run the same SEO validation against the Cloudflare branch preview URL and check mobile navigation and estimate links before merging.

The SEO validator checks canonical URLs, unique titles, descriptions, H1s,
JSON-LD parsing, internal link fragments, sitemap coverage, utility-page noindex,
real 404 responses, and legacy redirect/query preservation. It makes GET requests
only and never submits leads or requests indexing.

The root `404.html` prevents Cloudflare Pages from returning the homepage with
HTTP 200 for unknown URLs. Admin tools and the font preview remain outside the
sitemap and carry noindex directives. The retired deck quote URL retains its
existing permanent redirect to the deck/fence service page.

The Search Console companion is maintained on its separate PR/branch. Its tools
remain read-only; sitemap submission must be done through the authorized Search
Console UI. Submitting a sitemap does not guarantee indexing or rankings.
