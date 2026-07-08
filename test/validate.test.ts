import { describe, expect, it } from "vitest";
import { isValidKvk, parseIndDate, validateParse, type ParsedPage } from "../src/validate";
import type { SponsorEntry } from "../src/types";

function rows(n: number): SponsorEntry[] {
  return Array.from({ length: n }, (_, i) => ({
    name: `Company ${i} B.V.`,
    kvk: String(10000000 + i),
  }));
}

function page(entries: SponsorEntry[], date: string | null = "2026-07-01"): ParsedPage {
  return { entries, indUpdatedAt: date };
}

describe("parseIndDate", () => {
  it("parses the IND sentence", () => {
    expect(parseIndDate("The overview was last updated on 1 July 2026.")).toBe("2026-07-01");
  });

  it("parses double-digit days case-insensitively", () => {
    expect(parseIndDate("blah LAST UPDATED ON 17 december 2026 blah")).toBe("2026-12-17");
  });

  it("returns null when absent", () => {
    expect(parseIndDate("nothing here")).toBeNull();
  });
});

describe("isValidKvk", () => {
  it("accepts exactly 8 digits", () => {
    expect(isValidKvk("12345678")).toBe(true);
    expect(isValidKvk("1234567")).toBe(false);
    expect(isValidKvk("123456789")).toBe(false);
    expect(isValidKvk("1234567a")).toBe(false);
  });
});

describe("validateParse gates", () => {
  it("passes a sane scrape", () => {
    const verdict = validateParse(page(rows(5000)), 5100);
    expect(verdict.ok).toBe(true);
  });

  it("fails without a parsed date", () => {
    const verdict = validateParse(page(rows(5000), null), 5000);
    expect(verdict).toMatchObject({ ok: false });
  });

  it("fails on suspiciously few rows (layout change)", () => {
    const verdict = validateParse(page(rows(12)), 5000);
    expect(verdict).toMatchObject({ ok: false });
  });

  it("fails when >1% of KvK numbers malformed", () => {
    const entries = rows(2000);
    for (let i = 0; i < 50; i++) entries[i] = { name: `Bad ${i}`, kvk: "oops" };
    const verdict = validateParse(page(entries), 2000);
    expect(verdict).toMatchObject({ ok: false });
  });

  it("fails on >30% row count jump vs previous scrape", () => {
    const verdict = validateParse(page(rows(2000)), 5000);
    expect(verdict).toMatchObject({ ok: false });
  });

  it("first scrape has no previous count to compare", () => {
    const verdict = validateParse(page(rows(4000)), null);
    expect(verdict.ok).toBe(true);
  });

  it("filters out the rare malformed row while passing", () => {
    const entries = rows(5000);
    entries[0] = { name: "Weird", kvk: "pending" };
    const verdict = validateParse(page(entries), 5000);
    expect(verdict.ok).toBe(true);
    if (verdict.ok) expect(verdict.entries).toHaveLength(4999);
  });
});
