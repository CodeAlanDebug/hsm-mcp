import type { ScrapeStatus } from "./types";

/** Static landing page for browsers hitting the root URL. */
export function renderLanding(status: ScrapeStatus | null): string {
  const updated = status?.indUpdatedAt ?? "not yet loaded";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IND Sponsor Register MCP</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.6 system-ui, sans-serif; max-width: 46rem; margin: 3rem auto; padding: 0 1.25rem; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.15rem; margin-top: 2rem; }
  code, pre { font-family: ui-monospace, monospace; background: rgba(127,127,127,.14); border-radius: 4px; }
  code { padding: .1em .35em; }
  pre { padding: .8em 1em; overflow-x: auto; }
  .muted { opacity: .7; font-size: .9em; }
  a { color: inherit; }
  ul { padding-left: 1.2rem; }
</style>
</head>
<body>
<h1>IND Sponsor Register MCP</h1>
<p>An <a href="https://modelcontextprotocol.io">MCP</a> server that lets AI assistants check whether a Dutch company is an
<strong>IND recognised sponsor</strong> (Work register — covers work and highly skilled migrant residence purposes).
Mirrored from the official <a href="https://ind.nl/en/public-register-recognised-sponsors/public-register-work">IND public register</a>.</p>
<p class="muted">Register date: <strong>${updated}</strong> · checked daily, IND updates roughly monthly · <a href="/health">health</a></p>

<h2>Connect</h2>
<p>Claude Code:</p>
<pre>claude mcp add --transport http ind-sponsors https://hsm.codealan.com/mcp</pre>
<p>claude.ai / Claude Desktop: Settings → Connectors → Add custom connector → <code>https://hsm.codealan.com/mcp</code></p>
<p>Any MCP client (JSON config):</p>
<pre>{ "mcpServers": { "ind-sponsors": { "url": "https://hsm.codealan.com/mcp" } } }</pre>
<p class="muted">No auth. Rate limit: 30 requests/min per IP.</p>

<h2>Then just ask</h2>
<ul>
  <li>"Is <em>Adyen</em> a recognised sponsor for highly skilled migrants?"</li>
  <li>"Check these five companies from my shortlist against the IND register."</li>
  <li>"KvK <em>56317441</em> — who is this and can they sponsor?"</li>
</ul>

<h2>Reading the answers</h2>
<p>Tools return <strong>ranked candidates, not verdicts</strong>. The register lists registered legal names
("Adyen N.V."), while companies go by trade names ("Adyen") — so an empty result does not prove a company
cannot sponsor. A KvK-number match is identity-grade. Always confirm against the
<a href="https://ind.nl/en/public-register-recognised-sponsors">official register</a> before acting.</p>

<p class="muted">Unofficial project; data © IND. Source &amp; docs: <a href="https://github.com/CodeAlanDebug/hsm-mcp">github.com/CodeAlanDebug/hsm-mcp</a></p>
</body>
</html>`;
}
