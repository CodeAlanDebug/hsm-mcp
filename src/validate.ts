import type { SponsorEntry } from "./types";

export const KEY_CURRENT = "register:current";
export const KEY_STATUS = "status";

/** Parsed but not yet validated scrape result. */
export interface ParsedPage {
  entries: SponsorEntry[];
  indUpdatedAt: string | null;
}

/** English-month date as printed by ind.nl, e.g. "1 July 2026" -> "2026-07-01". */
export function parseIndDate(text: string): string | null {
  const m = text.match(
    /last updated on\s+(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i,
  );
  if (!m) return null;
  const months = ["january", "february", "march", "april", "may", "june", "july",
    "august", "september", "october", "november", "december"];
  const month = months.indexOf(m[2].toLowerCase()) + 1;
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(parseInt(m[1], 10)).padStart(2, "0")}`;
}

export function isValidKvk(kvk: string): boolean {
  return /^\d{8}$/.test(kvk);
}

/** Register older than this (by IND's own date) is stale — IND updates monthly. */
export const STALE_AFTER_DAYS = 45;

export function isStale(indUpdatedAt: string | null, consecutiveFailures: number): boolean {
  if (!indUpdatedAt) return true;
  const ageDays = (Date.now() - Date.parse(indUpdatedAt)) / 86_400_000;
  return ageDays > STALE_AFTER_DAYS || consecutiveFailures >= 3;
}

/**
 * Sanity gates: a scrape only replaces the stored register when it looks sane.
 * Any gate failure means "keep serving the last good data".
 */
export function validateParse(
  parsed: ParsedPage,
  previousRowCount: number | null,
): { ok: true; entries: SponsorEntry[] } | { ok: false; reason: string } {
  if (parsed.indUpdatedAt === null) {
    return { ok: false, reason: "could not parse 'last updated' date from page" };
  }
  const valid = parsed.entries.filter((e) => isValidKvk(e.kvk) && e.name.length > 0);
  if (valid.length < 1000) {
    return { ok: false, reason: `only ${valid.length} valid rows parsed (expected thousands)` };
  }
  const invalidRatio = 1 - valid.length / parsed.entries.length;
  if (invalidRatio > 0.01) {
    return {
      ok: false,
      reason: `${(invalidRatio * 100).toFixed(1)}% of rows have malformed KvK numbers`,
    };
  }
  if (previousRowCount !== null) {
    const change = Math.abs(valid.length - previousRowCount) / previousRowCount;
    if (change > 0.3) {
      return {
        ok: false,
        reason: `row count jumped ${previousRowCount} -> ${valid.length} (>30%), page layout may have changed`,
      };
    }
  }
  return { ok: true, entries: valid };
}
