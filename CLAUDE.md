# CLAUDE.md

MCP server mirroring the IND (Netherlands) public register of recognised sponsors
(Work category) for AI-assisted checking. Cloudflare Workers **Free plan** — every
design choice respects free-tier limits. Read `CONTEXT.md` for domain vocabulary
before changing tool behavior; `docs/adr/` records the decisions that are hard to
reverse.

## Commands

```bash
npm test              # vitest unit tests (pure logic only, no workers runtime)
npm run typecheck     # tsc --noEmit
npm run types         # regenerate worker-configuration.d.ts after wrangler.jsonc changes
npm run dev           # wrangler dev (local)
npm run deploy        # wrangler deploy
npx wrangler tail     # live logs (cron runs, scrape results)
```

Trigger a scrape locally: `wrangler dev`, then `curl "http://localhost:8787/cdn-cgi/handler/scheduled"` (wrangler's scheduled-event test endpoint; add `--test-scheduled` flag if needed).

## Architecture (why, not just what)

- `src/validate.ts` — pure policy: date parsing, KvK validation, sanity gates.
  Separated from `scraper.ts` so vitest runs without Workers-only APIs
  (`cloudflare:email`, `HTMLRewriter`). **Gates are load-bearing**: they are what
  keeps a silent IND page redesign from wiping good data.
- `src/scraper.ts` — scrape pipeline. Fail-soft: errors touch only the `status`
  KV key, never the register blob. Alert email fires once at exactly 3
  consecutive failures.
- `src/scraper-do.ts` — the scrape EXECUTES inside the `Scraper` Durable Object,
  not the scheduled handler. Free-plan Workers get 10 ms CPU per invocation and
  parsing ~13k rows exceeds it intermittently (observed "Worker exceeded CPU
  time limit"); DO requests are not subject to that cap. The cron handler only
  calls the DO stub. Don't "simplify" this back into the scheduled handler.
- Manual refresh: `POST /admin/scrape` with `Authorization: Bearer <SCRAPE_TOKEN>`
  (secret via `wrangler secret put SCRAPE_TOKEN`; rotate by putting a new value).
  Returns the scrape status JSON. Used for first data load and after IND
  publishes mid-month.
- `src/matcher.ts` — pure matching. The expensive index build happens in the
  Durable Object at query time (big CPU budget) and is cached per-isolate keyed
  by register version — NOT in the cron handler. Tunable: `FUZZY_MIN_SCORE`.
- `src/mcp.ts` — McpAgent + 2 tools. Tool descriptions carry the domain caveats
  (no-verdict, trade-name gap); treat description text as part of the API.
- `src/resolver.ts` — `EntityResolver` seam. A future KvK-API resolver
  (trade-name lookup, €6.40/month) plugs in here; see CONTEXT.md "Registered
  Name vs Trade Name".
- KV layout: `register:current` (compact blob), `snapshot:<yyyy-mm-dd>` (one per
  IND publication date, never delete — future diff feature depends on them),
  `status` (scrape bookkeeping).

## Constraints

- Workers Free plan: 100k req/day, 10 ms CPU (Worker), 5 crons. DOs are
  SQLite-backed only (`new_sqlite_classes`) — required for free plan.
- `wrangler.jsonc` is **gitignored** (holds account id, KV namespace id,
  emails) — copy `wrangler.example.jsonc` and fill it in. Workers custom
  domains require the zone and the Worker on the **same account**. With
  multiple Cloudflare accounts on one machine, always pin `account_id` in the
  config or non-interactive wrangler commands fail with an account-picker
  error.
- `wrangler dev --remote` is **not supported** for Workers with Durable
  Objects — use local dev, or the `/admin/scrape` endpoint against production.
- `agents` pins `@modelcontextprotocol/sdk` **exactly** (currently 1.23.0). Root
  package.json must match or tsc breaks on duplicated private types. Check with
  `npm ls @modelcontextprotocol/sdk` after upgrading either.
- IND page markup: organisation cells are `<th scope="row">`, NOT `<td>` — the
  parser matches both; keep it that way.
- No auth by design (public data). Abuse control: in-Worker per-IP rate limit
  (30/min, `unsafe` ratelimit binding) + optionally a WAF rate-limiting rule on
  the zone (dashboard, not code).

## CI/CD

GitHub Actions (`.github/workflows/`):

- `ci.yml` — every PR/push: typecheck + tests (binding types generated from the
  placeholder example config, no secrets needed). Push to `main` additionally
  deploys: `scripts/make-config.mjs` builds wrangler.jsonc from repo secrets
  (`CF_ACCOUNT_ID`, `KV_NAMESPACE_ID`, `ALERT_FROM`, `ALERT_TO`,
  `ROUTE_PATTERN`), then `wrangler-action` deploys with
  `CLOUDFLARE_API_TOKEN` (scoped token: Workers Scripts:Edit + Workers KV
  Storage:Edit on the account, Workers Routes:Edit on the zone).
- `health.yml` — daily probe of `/health`; the endpoint returns 503 when the
  register is stale or scrapes keep failing, failing the workflow, which makes
  GitHub email the repo owner. No third-party monitoring service.

**Deploys go through CI** (push to main). Local `wrangler deploy` still works
with a filled-in local wrangler.jsonc but is the exception, not the norm.

## Setup from a fresh clone (local dev)

1. `cp wrangler.example.jsonc wrangler.jsonc`, fill `account_id`, route pattern,
   alert emails.
2. `npm install`
3. `npx wrangler kv namespace create REGISTER` → paste id into wrangler.jsonc.
4. `openssl rand -hex 24 | npx wrangler secret put SCRAPE_TOKEN`
5. Email Routing enabled on the zone + destination address verified — until
   then alert emails fail at runtime (caught + logged, scraping unaffected).
   Or delete the `send_email` block + `sendAlert` call.
6. `npx wrangler deploy`, then first data load:
   `curl -X POST https://<your-domain>/admin/scrape -H "Authorization: Bearer <token>"`
7. Optional: WAF rate-limiting rule on the zone (e.g. 30 req / 1 min per IP,
   Block) as zero-CPU first line; the in-Worker limit stays as defense in depth.

## MCP client config

```json
{ "mcpServers": { "ind-sponsors": { "url": "https://hsm.codealan.com/mcp" } } }
```
