/** One row of the IND Work register: registered organisation name + KvK number. */
export interface SponsorEntry {
  name: string;
  kvk: string;
}

/** Compact register blob stored in KV under `register:current` and `snapshot:<date>`. */
export interface RegisterBlob {
  /** "last updated" date printed on the IND page, ISO yyyy-mm-dd. */
  indUpdatedAt: string;
  /** When our scraper wrote this blob, ISO datetime. */
  scrapedAt: string;
  rowCount: number;
  /** [name, kvk] pairs — arrays keep the blob small. */
  entries: [string, string][];
}

/** Scrape bookkeeping stored in KV under `status`. */
export interface ScrapeStatus {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
  indUpdatedAt: string | null;
  rowCount: number | null;
}

export type MatchType =
  | "exact_kvk"
  | "exact_name"
  | "base_name"
  | "substring"
  | "fuzzy";

export interface Candidate {
  name: string;
  kvk_number: string;
  match_type: MatchType;
  /** 0..1, higher is a stronger match. */
  score: number;
}
