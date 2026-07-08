# 0001 — search_sponsors returns ranked candidates, never a verdict

Date: 2026-07-08
Status: accepted

## Context

The core question users ask is "can company X sponsor my visa?" — a yes/no.
Company names in the IND register are registered legal names; queries arrive as
trade names, abbreviations, or misspellings. Any server-side yes/no must bake in
a similarity threshold, and a false **negative** (telling a job seeker a real
sponsor can't sponsor) is the worst possible failure of this tool.

Two designs were considered:

1. **Verdict**: `{ sponsored: boolean, confidence: number }` — convenient for
   dumb clients, but the threshold choice owns the false-negative liability.
2. **Ranked candidates**: `{ candidates: [{name, kvk_number, match_type, score}] }`
   — the consumer (an LLM) judges whether "Adyen N.V." is the "Adyen" it was
   asked about. LLMs are strong at exactly this judgement.

## Decision

The tool returns ranked candidates with match metadata and never a boolean
verdict. Empty results carry an explicit caveat that no-match does not mean
not-sponsored (trade-name gap). The tool description instructs the client to
judge and to relay the caveat.

## Consequences

- MCP clients other than LLMs get no direct answer; they would need their own
  decision layer. Accepted: LLMs are the only intended consumer.
- The tool contract is the public API — flipping to verdicts later would break
  prompts and client expectations that grew around candidate lists. This is the
  hard-to-reverse part and why this ADR exists.
- Matching thresholds (`FUZZY_MIN_SCORE`) only control noise in the candidate
  list, not correctness of a verdict — tuning them is low-risk.
