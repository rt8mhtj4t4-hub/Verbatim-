# DE-JURE Support — Odesa pilot
Current development branch: support-odesa-pilot. Do not deploy to the production branch without approval.

## 2026-12-10
- Official directory: 91 communities; 7 district administrations; oblast authorities and Odesa city.
- Initial program inventory: 10 evidence-backed entries, of which one closed competition is excluded. Other entries are potential routes, not confirmation of an open intake or eligibility.
- Data extraction: bounded CLI crawl of registry sources; HTML, PDF, DOCX, DOC; errors, pending links and unreadable scans remain visible.
- Offline matching: separate city/oblast scopes; no inferred manufacturing from printing/warehouse. This is deterministic matching, not full AI reasoning.
- Production integration is not yet deployed. Never write to legacy Verbatim files. No API keys, user case texts or scraped personal data in this public repository.

## Local commands (Node 22; pdftotext, unzip, antiword)
```sh
node --check support/server.mjs
node --test support/pilot/*.test.mjs
node support/pilot/registry.mjs /data/de-jure-support-pilot/registry.json
node support/pilot/crawl.mjs /data/de-jure-support-pilot/registry.json /data/de-jure-support-pilot
```
Run the crawl only in an authorized isolated environment with a dedicated writable volume directory. Do not assert complete coverage from a bounded scan. Review all source failures, redirects and missing domains; scans without text need OCR/manual review. Extracted evidence is not automatically a verified program. The crawler currently writes raw evidence and audit metadata; conversion to reviewed structured entries and indexing of new entries for the advisor still require implementation.

## Remaining gates
1. Real source registry import, measure coverage and resolve missing websites.
2. Live crawl and document extraction checks; incremental crawling, retries and source coverage dashboard.
3. Structured extraction/validation and review of legal acts, deadlines, territorial and sector conditions; persistent program repository and search index.
4. Repair AI credentials/provider availability and use AI for case facts and comparison to actual extracted criteria; do not silently fall back to pretending AI is working.
5. End-to-end tests with live data, including Odesa city vs other communities, incomplete facts, expired intakes, and API outage.
6. Publish only after acceptance. Existing Railway service and legacy archive untouched.

## Verified progress 2026-12-10 (second stage)
- Registry run 48509165151: 91/91 community profiles; 81 eligible website addresses; 10 missing/review candidates. Subsequent explicit source corrections added for those 10; live reachability remains separate from discovery.
- First region-wide bounded crawl run 48509995528 started. Four pages per source only; not a complete program inventory. Public runner must not publish document contents or user data. Production data directory remains separate from Verbatim archive.
- New legal source: Odesa OVA order 534/A-2026, 20 May 2026, updated version of 2021–2026 SME program. Assessment and exhibition measures now have source-specific caps, actual conditions and contact. Intake depends on budget; not confirmed open. Eleven seed measures, one excluded as closed.
- Persistent reviewed entries and candidate index implemented; automatic legal consolidation/review and production ingestion remain release gates. API failures 401/429/404 still unresolved. Do not deploy until tested with functioning provider and real data.


## 2026-12-17 — Odesa + agriculture + employment regression fix
- City mentioned explicitly in the case refines a broad Odesa oblast input, but never overrides a different explicit location outside the pilot.
- Direct matching is preserved as conditional evidence, independently of AI shortlist. New/agricultural matches ask for facts such as location of fields, DAR, exact losses and workers; no ECA damage compensation unless prior participation is established. Crop loss 2027 is upcoming, not open.
- 56 catalog entries (44 national, 12 regional, including closed/suspended records). Added the official oblast "Agrarna Odeshchyna 2026–2030" framework, national crop loss/demining/irrigation/fortifications/frontline routes, dedicated employment compensation and partial unemployment; updated Tochka Opory and seasonal FAO intake through 20 December. Program existence, intake, case eligibility, and exhaustive coverage are separate.
- Live search returns independently sourced conditional and confirmed routes, restricts domains, caches per case, uses official ministries/DAR/DCZ/local agencies, caps concurrent calls at two and default live requests at 20/day per server process, and cools down unavailable/credit-exhausted providers. Enable via SUPPORT_LIVE_SEARCH=true only when authorized; actual external provider availability requires a live probe. No billing or tariff change.
- Remaining: full legal and intake verification of all programs, exhaustive regional/ministerial crawl and source monitoring; no completeness claim.
- Test via node --test support/pilot/*.test.mjs; includes user screenshot reproduction, AI omission and live-search conditional/limit mocks, and non-pilot/outage behavior.
