import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { McpAgent } from "agents/mcp";
import { z } from "zod";
import { buildIndex, type RegisterIndex } from "./matcher";
import { LocalFuzzyResolver, type EntityResolver } from "./resolver";
import { KEY_CURRENT, KEY_STATUS } from "./validate";
import type { RegisterBlob, ScrapeStatus } from "./types";

/** Register older than this (by IND's own date) is flagged stale — IND updates monthly. */
const STALE_AFTER_DAYS = 45;

// Index cache survives across requests in the same isolate; rebuilt only when
// the stored register version changes (roughly once a month).
let cachedIndex: RegisterIndex | null = null;

async function loadIndex(kv: KVNamespace): Promise<RegisterIndex | null> {
  const blob = await kv.get<RegisterBlob>(KEY_CURRENT, "json");
  if (!blob) return null;
  const version = `${blob.indUpdatedAt}:${blob.rowCount}`;
  if (!cachedIndex || cachedIndex.version !== version) {
    cachedIndex = buildIndex(blob);
  }
  return cachedIndex;
}

function isStale(indUpdatedAt: string, status: ScrapeStatus | null): boolean {
  const ageDays = (Date.now() - Date.parse(indUpdatedAt)) / 86_400_000;
  return ageDays > STALE_AFTER_DAYS || (status?.consecutiveFailures ?? 0) >= 3;
}

const NO_MATCH_NOTE =
  "No match found. This does NOT prove the company cannot sponsor: the register " +
  "lists registered legal names, while companies often go by trade names. " +
  "Try the legal name (often ends in B.V. or N.V.) or the 8-digit KvK number.";

export class HsmMcp extends McpAgent<Env, Record<string, never>, Record<string, never>> {
  server = new McpServer({ name: "ind-sponsor-register", version: "0.1.0" });
  resolver: EntityResolver = new LocalFuzzyResolver();

  async init() {
    this.server.registerTool(
      "search_sponsors",
      {
        description:
          "Search the IND (Netherlands) public register of recognised sponsors, Work category " +
          "(covers work and highly skilled migrant residence purposes). Input: a company name " +
          "or an 8-digit KvK number. Returns ranked candidate matches — it does NOT return a " +
          "yes/no verdict; judge from the candidates whether they are the company in question. " +
          "An empty result does not prove a company is unrecognised (trade names differ from " +
          "registered names). A KvK number match is identity-grade.",
        inputSchema: {
          query: z.string().min(2).describe("Company name or 8-digit KvK number"),
          limit: z.number().int().min(1).max(20).default(5),
        },
      },
      async ({ query, limit }) => {
        const index = await loadIndex(this.env.REGISTER);
        if (!index) {
          return jsonResult({
            error: "Register not loaded yet — the first scrape has not run. Try get_register_status.",
          });
        }
        const status = await this.env.REGISTER.get<ScrapeStatus>(KEY_STATUS, "json");
        const candidates = await this.resolver.resolve(index, query, limit);
        return jsonResult({
          candidates,
          register_updated: index.indUpdatedAt,
          stale: isStale(index.indUpdatedAt, status),
          ...(candidates.length === 0 ? { note: NO_MATCH_NOTE } : {}),
        });
      },
    );

    this.server.registerTool(
      "get_register_status",
      {
        description:
          "Freshness and health of the mirrored IND recognised-sponsor register (Work). " +
          "Report the register date when citing results; warn the user when stale is true.",
        inputSchema: {},
      },
      async () => {
        const [index, status] = await Promise.all([
          loadIndex(this.env.REGISTER),
          this.env.REGISTER.get<ScrapeStatus>(KEY_STATUS, "json"),
        ]);
        return jsonResult({
          ind_last_updated: index?.indUpdatedAt ?? null,
          row_count: index?.rowCount ?? null,
          last_scrape_success: status?.lastSuccessAt ?? null,
          last_scrape_attempt: status?.lastAttemptAt ?? null,
          consecutive_failures: status?.consecutiveFailures ?? 0,
          last_error: status?.lastError ?? null,
          stale: index ? isStale(index.indUpdatedAt, status ?? null) : true,
          source: this.env.REGISTER_URL,
        });
      },
    );
  }
}

function jsonResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}
