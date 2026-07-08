import type { Candidate, MatchType, RegisterBlob } from "./types";

/**
 * Trailing Dutch legal-form tokens stripped for the "base name" comparison.
 * Conservative on purpose: "Holding", "Group" etc. are part of the distinctive
 * name and must NOT be stripped.
 */
const LEGAL_SUFFIXES = new Set([
  "bv", "nv", "vof", "cv", "ua", "se", "bva", "cooperatief", "cooperatie",
]);

/** Lowercase, strip diacritics, unify punctuation to spaces, collapse whitespace. */
export function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " en ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Normalized name with trailing legal-form tokens removed ("adyen n v" -> "adyen").
 * Punctuation normalization splits "N.V." into "n v", so suffixes are matched
 * as joined runs of up to 3 trailing tokens, never consuming the whole name.
 */
export function baseName(norm: string): string {
  const tokens = norm.split(" ");
  let changed = true;
  while (changed && tokens.length > 1) {
    changed = false;
    for (const k of [3, 2, 1]) {
      if (tokens.length > k && LEGAL_SUFFIXES.has(tokens.slice(-k).join(""))) {
        tokens.length -= k;
        changed = true;
        break;
      }
    }
  }
  return tokens.join(" ");
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const grams = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) {
    grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** Sørensen–Dice similarity over character trigrams, 0..1. */
export function diceSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const g of small) if (large.has(g)) shared++;
  return (2 * shared) / (a.size + b.size);
}

interface IndexedEntry {
  name: string;
  kvk: string;
  norm: string;
  base: string;
  grams: Set<string>;
}

/**
 * Search index built once per register version per isolate.
 * Building over ~5k rows costs tens of ms — done inside the Durable Object
 * (large CPU budget) and cached, never in the cron handler.
 */
export interface RegisterIndex {
  version: string;
  indUpdatedAt: string;
  scrapedAt: string;
  rowCount: number;
  entries: IndexedEntry[];
  byKvk: Map<string, IndexedEntry>;
  byNorm: Map<string, IndexedEntry[]>;
  byBase: Map<string, IndexedEntry[]>;
  /** token -> entry indices, used to shortlist fuzzy comparisons. */
  tokenIndex: Map<string, number[]>;
}

export function buildIndex(blob: RegisterBlob): RegisterIndex {
  const entries: IndexedEntry[] = blob.entries.map(([name, kvk]) => {
    const norm = normalize(name);
    return { name, kvk, norm, base: baseName(norm), grams: trigrams(norm) };
  });

  const byKvk = new Map<string, IndexedEntry>();
  const byNorm = new Map<string, IndexedEntry[]>();
  const byBase = new Map<string, IndexedEntry[]>();
  const tokenIndex = new Map<string, number[]>();

  entries.forEach((e, i) => {
    byKvk.set(e.kvk, e);
    push(byNorm, e.norm, e);
    push(byBase, e.base, e);
    for (const token of new Set(e.norm.split(" "))) {
      const list = tokenIndex.get(token);
      if (list) list.push(i);
      else tokenIndex.set(token, [i]);
    }
  });

  return {
    version: `${blob.indUpdatedAt}:${blob.rowCount}`,
    indUpdatedAt: blob.indUpdatedAt,
    scrapedAt: blob.scrapedAt,
    rowCount: blob.rowCount,
    entries,
    byKvk,
    byNorm,
    byBase,
    tokenIndex,
  };
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// Tunable ranking knobs. FUZZY_MIN_SCORE is the main lever: lower it if real
// companies you search for come back empty; raise it if results get noisy.
const FUZZY_MIN_SCORE = 0.45;
const SUBSTRING_SCORE = 0.8;
const BASE_NAME_SCORE = 0.95;

export function search(index: RegisterIndex, rawQuery: string, limit = 5): Candidate[] {
  const query = rawQuery.trim();

  // A bare 8-digit query is a KvK number: identity lookup, no name guessing.
  const kvkQuery = query.replace(/\s+/g, "");
  if (/^\d{8}$/.test(kvkQuery)) {
    const hit = index.byKvk.get(kvkQuery);
    return hit ? [candidate(hit, "exact_kvk", 1)] : [];
  }

  const norm = normalize(query);
  if (norm === "") return [];
  const base = baseName(norm);

  const results = new Map<string, Candidate>(); // keyed by kvk, best match wins
  const add = (e: IndexedEntry, type: MatchType, score: number) => {
    const existing = results.get(e.kvk);
    if (!existing || existing.score < score) results.set(e.kvk, candidate(e, type, score));
  };

  for (const e of index.byNorm.get(norm) ?? []) add(e, "exact_name", 1);
  for (const e of index.byBase.get(base) ?? []) add(e, "base_name", BASE_NAME_SCORE);

  // Substring pass over all norms — native `includes` over 5k short strings is ~1 ms.
  if (norm.length >= 3) {
    for (const e of index.entries) {
      if (e.norm.includes(norm) || norm.includes(e.base)) {
        add(e, "substring", SUBSTRING_SCORE * lengthRatio(norm, e.norm));
      }
    }
  }

  // Fuzzy pass only over entries sharing at least one query token.
  const shortlist = new Set<number>();
  for (const token of new Set(base.split(" "))) {
    for (const i of index.tokenIndex.get(token) ?? []) shortlist.add(i);
  }
  if (shortlist.size > 0) {
    const queryGrams = trigrams(norm);
    for (const i of shortlist) {
      const e = index.entries[i];
      const score = diceSimilarity(queryGrams, e.grams);
      if (score >= FUZZY_MIN_SCORE) add(e, "fuzzy", round3(score * 0.9));
    }
  }

  return [...results.values()]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

function candidate(e: IndexedEntry, match_type: MatchType, score: number): Candidate {
  return { name: e.name, kvk_number: e.kvk, match_type, score: round3(score) };
}

function lengthRatio(a: string, b: string): number {
  return Math.min(a.length, b.length) / Math.max(a.length, b.length);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
