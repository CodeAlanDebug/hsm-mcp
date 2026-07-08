# hsm-mcp

Remote MCP server that mirrors the [IND public register of recognised sponsors
(Work)](https://ind.nl/en/public-register-recognised-sponsors/public-register-work)
— the list of Dutch organisations that can sponsor work / highly-skilled-migrant
residence permits — and makes it queryable by AI assistants.

IND publishes the register as a monthly-updated HTML page with no API. This
Worker scrapes it daily (write-on-change), stores it in KV with monthly
snapshots, and serves two MCP tools over Streamable HTTP:

- **`search_sponsors`** — company name or 8-digit KvK number in, ranked candidate
  matches out (exact / base-name / substring / fuzzy). Deliberately returns
  candidates, not a yes/no verdict: the register lists registered legal names,
  queries use trade names, and the calling LLM is the right judge of whether
  "Adyen N.V." is the "Adyen" you meant. See `docs/adr/0001`.
- **`get_register_status`** — register date, scrape health, staleness flag.

Runs entirely on the Cloudflare free tier: Workers + KV + SQLite-backed Durable
Objects (McpAgent) + cron + Email Routing for scrape-failure alerts.

## Use

```json
{ "mcpServers": { "ind-sponsors": { "url": "https://hsm.codealan.com/mcp" } } }
```

Setup, architecture, and deploy steps: see [CLAUDE.md](./CLAUDE.md).

Unofficial project; data © IND, republished for easier checking. Always verify
with the [official register](https://ind.nl/en/public-register-recognised-sponsors)
before acting on it.
