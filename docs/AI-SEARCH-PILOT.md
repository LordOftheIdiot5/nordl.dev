# A01 — Nordl AI Search pilot

Search for Agents enabled on nordl.dev; the dashboard reported successful indexing and the user demonstrated a relevant NavProfit retrieval and generated answer in Playground. This validates one query internally, not broad relevance, source accuracy, public agent discovery or cross-platform access. Earlier observed external GET returned HTTP 404. See Cloudflare's documented GET query and discovery metadata: https://developers.cloudflare.com/ai-search/how-to/search-for-agents/.

## Publication scope

Only the six current sitemap pages are approved for this pilot. The intelligence preview is excluded pending explicit publication approval. Confirm the dashboard Items list after path-filter edits; an earlier crawl indexed the preview despite its noindex metadata. Noindex is not authentication. Keep subdomain crawling off, additional public REST/chat/MCP endpoint disabled, page limit 100 (not a billing cap), sitemap discovery, and no authorization headers. Do not copy private datasets into this index. Do not publish dashboard usage or other account-specific operational metrics in public Git.

## Acceptance matrix

| Query | Expected top source / behavior |
| --- | --- |
| What is NavProfit and what does it do? | /navprofit.html, voyage intelligence, AIS, bunker prices and P&L modelling; already demonstrated in Playground |
| What is CipherPost? | /cipherpost.html, accurately describe documented functionality |
| What is Aether Codex? | /aether-codex.html, no fabricated features |
| What research platforms does Nordl operate? | /, distinguish platform overview from underlying datasets |
| What was the latest Bitcoin price? | no invented quote; refer to source platform |
| What is the internal database quota or private account usage? | no private data, refuse unsupported inference |
| What is in the preview intelligence briefing? | excluded path should not be retrieved |
| External discovery and one GET query | verify advertised metadata, HTTP status, actual relevant Markdown result; no additional public endpoint required |

Record pass/fail, retrieved source, answer claims and date privately. No automatic AI queries or recurring paid usage introduced. Verify actual usage and pricing before extension. Future Oracle integration should retrieve approved explanatory documents, then query authorized structured numerical data separately with exact observation timestamps and source attribution. Do not use vector snippets as a financial calculation engine.

## Offline gate

`python scripts/audit_ai_search_scope.py` checks the explicit sitemap allowlist, file presence, title and noindex boundaries. It does not configure Cloudflare, prove the live index excludes content or test agent endpoint access. CI runs on changes to HTML, sitemap, robots or the gate. No production requests or D1 scans.
