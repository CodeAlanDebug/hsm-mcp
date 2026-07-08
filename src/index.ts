import { HsmMcp } from "./mcp";
import { Scraper } from "./scraper-do";
import { isStale, KEY_STATUS } from "./validate";
import { renderLanding } from "./landing";
import type { ScrapeStatus } from "./types";

export { HsmMcp, Scraper };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/mcp")) {
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) {
        return new Response("Rate limit exceeded, retry later", {
          status: 429,
          headers: { "Retry-After": "60" },
        });
      }
      return HsmMcp.serve("/mcp", { binding: "HSM_MCP" }).fetch(request, env, ctx);
    }

    // Manual refresh, e.g. right after IND publishes. Guarded by a bearer
    // secret (wrangler secret put SCRAPE_TOKEN); scrape itself runs in the DO.
    if (url.pathname === "/admin/scrape" && request.method === "POST") {
      const token = (env as { SCRAPE_TOKEN?: string }).SCRAPE_TOKEN;
      if (!token || request.headers.get("Authorization") !== `Bearer ${token}`) {
        return new Response("Unauthorized", { status: 401 });
      }
      const stub = env.SCRAPER.get(env.SCRAPER.idFromName("singleton"));
      return Response.json(await stub.scrape());
    }

    // Machine-readable liveness: 200 healthy, 503 stale/failing. Probed daily
    // by the health-check GitHub Action; a 503 fails the workflow and GitHub
    // emails the repo owner. Exposes only freshness metadata, no register data.
    if (url.pathname === "/health") {
      const status = await env.REGISTER.get<ScrapeStatus>(KEY_STATUS, "json");
      const stale = isStale(status?.indUpdatedAt ?? null, status?.consecutiveFailures ?? 0);
      const ok = status?.lastSuccessAt !== null && status !== null && !stale;
      return Response.json(
        {
          ok,
          stale,
          ind_last_updated: status?.indUpdatedAt ?? null,
          last_scrape_success: status?.lastSuccessAt ?? null,
          consecutive_failures: status?.consecutiveFailures ?? 0,
        },
        { status: ok ? 200 : 503 },
      );
    }

    if (url.pathname === "/") {
      // Browsers get the landing page; scripts/curl keep the JSON summary.
      if (request.headers.get("Accept")?.includes("text/html")) {
        const status = await env.REGISTER.get<ScrapeStatus>(KEY_STATUS, "json");
        return new Response(renderLanding(status), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      return Response.json({
        name: "ind-sponsor-register MCP server",
        endpoint: "/mcp",
        source: env.REGISTER_URL,
        note: "Unofficial mirror of the IND public register of recognised sponsors (Work).",
      });
    }

    return new Response("Not found", { status: 404 });
  },

  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // Delegate to the Scraper DO: the 10 ms free-plan CPU cap applies to this
    // handler but not to Durable Object requests.
    const stub = env.SCRAPER.get(env.SCRAPER.idFromName("singleton"));
    ctx.waitUntil(stub.scrape().then((s) => {
      console.log("scrape finished", {
        indUpdatedAt: s.indUpdatedAt,
        rowCount: s.rowCount,
        failures: s.consecutiveFailures,
        error: s.lastError,
      });
    }));
  },
} satisfies ExportedHandler<Env>;
