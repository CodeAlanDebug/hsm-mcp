import { createMimeMessage } from "mimetext";
import { EmailMessage } from "cloudflare:email";
import type { RegisterBlob, ScrapeStatus, SponsorEntry } from "./types";
import { KEY_CURRENT, KEY_STATUS, parseIndDate, validateParse, type ParsedPage } from "./validate";

export { KEY_CURRENT, KEY_STATUS };

const ALERT_AFTER_FAILURES = 3;

/**
 * Stream-parse the IND page. HTMLRewriter is native (cheap CPU); the JS side
 * only accumulates cell text. Rows are accepted when they have >=2 cells and
 * the KvK cell is digits — resilient to extra columns or multiple tables.
 * NOTE: IND marks the organisation cell as `<th scope="row">` (accessibility
 * markup), so cell handlers must match th AND td. The digit check on the last
 * cell filters out the `<th scope="col">` header row.
 */
export async function fetchAndParse(url: string, contact: string): Promise<ParsedPage> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": `hsm-mcp/0.1 (personal sponsor-register checker; contact: ${contact})`,
      "Accept": "text/html",
      "Accept-Language": "en",
    },
  });
  if (!response.ok) {
    throw new Error(`IND page fetch failed: HTTP ${response.status}`);
  }

  const entries: SponsorEntry[] = [];
  let cells: string[] = [];
  let cellText = "";
  let pageText = "";

  const rewriter = new HTMLRewriter()
    .on("tr", {
      element() {
        cells = [];
      },
    })
    .on("th, td", {
      element(el) {
        cellText = "";
        el.onEndTag(() => {
          cells.push(cellText.trim().replace(/\s+/g, " "));
          if (cells.length >= 2) {
            const kvk = cells[cells.length - 1].replace(/\s+/g, "");
            const name = cells[0];
            if (/^\d{8}$/.test(kvk) && name) {
              entries.push({ name, kvk });
              cells = [];
            }
          }
        });
      },
      text(t) {
        cellText += t.text;
      },
    })
    .on("p, h1, h2, h3, div", {
      text(t) {
        // Only keep enough page text to find the "last updated" sentence.
        if (pageText.length < 20000) pageText += t.text + " ";
      },
    });

  // Consume the transformed stream so all handlers run.
  await rewriter.transform(response).arrayBuffer();

  return { entries, indUpdatedAt: parseIndDate(pageText) };
}

async function readStatus(kv: KVNamespace): Promise<ScrapeStatus> {
  const stored = await kv.get<ScrapeStatus>(KEY_STATUS, "json");
  return (
    stored ?? {
      lastAttemptAt: null,
      lastSuccessAt: null,
      consecutiveFailures: 0,
      lastError: null,
      indUpdatedAt: null,
      rowCount: null,
    }
  );
}

/** Daily cron entry point. Fail-soft: errors update status, never stored data. */
export async function runScrape(env: Env): Promise<ScrapeStatus> {
  const now = new Date().toISOString();
  const status = await readStatus(env.REGISTER);
  status.lastAttemptAt = now;

  try {
    const parsed = await fetchAndParse(env.REGISTER_URL, env.ALERT_FROM);
    const verdict = validateParse(parsed, status.rowCount);
    if (!verdict.ok) throw new Error(verdict.reason);

    const changed =
      parsed.indUpdatedAt !== status.indUpdatedAt ||
      verdict.entries.length !== status.rowCount;

    if (changed) {
      const blob: RegisterBlob = {
        indUpdatedAt: parsed.indUpdatedAt!,
        scrapedAt: now,
        rowCount: verdict.entries.length,
        entries: verdict.entries.map((e) => [e.name, e.kvk]),
      };
      const json = JSON.stringify(blob);
      await env.REGISTER.put(KEY_CURRENT, json);
      // Snapshot keyed by IND's own date — history for future diff tooling.
      await env.REGISTER.put(`snapshot:${parsed.indUpdatedAt}`, json);
    }

    status.lastSuccessAt = now;
    status.consecutiveFailures = 0;
    status.lastError = null;
    status.indUpdatedAt = parsed.indUpdatedAt;
    status.rowCount = verdict.entries.length;
  } catch (err) {
    status.consecutiveFailures += 1;
    status.lastError = err instanceof Error ? err.message : String(err);
    if (status.consecutiveFailures === ALERT_AFTER_FAILURES) {
      await sendAlert(env, status).catch((e) =>
        console.error("alert email failed", e),
      );
    }
  }

  await env.REGISTER.put(KEY_STATUS, JSON.stringify(status));
  return status;
}

async function sendAlert(env: Env, status: ScrapeStatus): Promise<void> {
  const msg = createMimeMessage();
  msg.setSender({ name: "hsm-mcp scraper", addr: env.ALERT_FROM });
  msg.setRecipient(env.ALERT_TO);
  msg.setSubject(`hsm-mcp: IND register scrape failing (${status.consecutiveFailures}x)`);
  msg.addMessage({
    contentType: "text/plain",
    data: [
      `The IND sponsor register scrape has failed ${status.consecutiveFailures} times in a row.`,
      ``,
      `Last error: ${status.lastError}`,
      `Last success: ${status.lastSuccessAt ?? "never"}`,
      `Register still serving data from: ${status.indUpdatedAt ?? "unknown"}`,
      ``,
      `Check ${env.REGISTER_URL} — the page layout may have changed.`,
    ].join("\n"),
  });
  await env.ALERT_EMAIL.send(new EmailMessage(env.ALERT_FROM, env.ALERT_TO, msg.asRaw()));
}
