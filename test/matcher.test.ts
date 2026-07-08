import { describe, expect, it } from "vitest";
import { baseName, buildIndex, normalize, search } from "../src/matcher";
import type { RegisterBlob } from "../src/types";

function makeIndex(entries: [string, string][]): ReturnType<typeof buildIndex> {
  const blob: RegisterBlob = {
    indUpdatedAt: "2026-07-01",
    scrapedAt: "2026-07-08T00:00:00Z",
    rowCount: entries.length,
    entries,
  };
  return buildIndex(blob);
}

const index = makeIndex([
  ["Adyen N.V.", "34259528"],
  ["Booking.com B.V.", "31047344"],
  ["ASML Netherlands B.V.", "17085815"],
  ["Coöperatie Zuivelfabriek U.A.", "12345678"],
  ["Machinefabriek & Staalbouw Nederland B.V.", "87654321"],
  ["Adyen Support Services B.V.", "11112222"],
]);

describe("normalize", () => {
  it("lowercases and strips punctuation", () => {
    expect(normalize("Booking.com B.V.")).toBe("booking com b v");
  });

  it("strips diacritics", () => {
    expect(normalize("Coöperatie")).toBe("cooperatie");
  });

  it("unifies ampersand", () => {
    expect(normalize("Machinefabriek & Staalbouw")).toBe("machinefabriek en staalbouw");
  });
});

describe("baseName", () => {
  it("strips trailing legal suffixes", () => {
    expect(baseName(normalize("Adyen N.V."))).toBe("adyen");
    expect(baseName(normalize("ASML Netherlands B.V."))).toBe("asml netherlands");
  });

  it("never strips the whole name", () => {
    expect(baseName(normalize("B.V."))).toBe("b v");
  });
});

describe("search", () => {
  it("finds a company by short name despite legal suffix (the Adyen case)", () => {
    const results = search(index, "Adyen");
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].name).toBe("Adyen N.V.");
    expect(results[0].score).toBeGreaterThanOrEqual(0.9);
  });

  it("exact KvK number lookup is identity-grade", () => {
    const results = search(index, "34259528");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      name: "Adyen N.V.",
      match_type: "exact_kvk",
      score: 1,
    });
  });

  it("KvK number with spaces still matches", () => {
    const results = search(index, "3425 9528");
    expect(results).toHaveLength(1);
    expect(results[0].match_type).toBe("exact_kvk");
  });

  it("unknown KvK number returns empty, not fuzzy noise", () => {
    expect(search(index, "99999999")).toHaveLength(0);
  });

  it("exact registered name scores 1", () => {
    const results = search(index, "Booking.com B.V.");
    expect(results[0]).toMatchObject({ match_type: "exact_name", score: 1 });
  });

  it("handles diacritics and ampersands in queries", () => {
    expect(search(index, "Cooperatie Zuivelfabriek")[0].kvk_number).toBe("12345678");
    expect(search(index, "Machinefabriek and Staalbouw").length + search(index, "Machinefabriek & Staalbouw").length).toBeGreaterThan(0);
  });

  it("typo still fuzzy-matches", () => {
    const results = search(index, "Bookng.com");
    expect(results.some((r) => r.kvk_number === "31047344")).toBe(true);
  });

  it("ranks the closer Adyen entity above the longer one", () => {
    const results = search(index, "Adyen", 5);
    const names = results.map((r) => r.name);
    expect(names.indexOf("Adyen N.V.")).toBeLessThan(names.indexOf("Adyen Support Services B.V."));
  });

  it("garbage query returns empty", () => {
    expect(search(index, "Zzyzx Quux Corp")).toHaveLength(0);
  });

  it("respects limit", () => {
    expect(search(index, "B.V.", 2).length).toBeLessThanOrEqual(2);
  });
});
