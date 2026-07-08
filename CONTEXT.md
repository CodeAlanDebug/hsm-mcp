# Ubiquitous Language — hsm-mcp

Glossary only. No implementation details.

## Recognised Sponsor (erkend referent)
An organisation recognised by the IND (Immigratie- en Naturalisatiedienst) that may
sponsor residence permits. Recognition is per purpose category; this project covers
only the **Work register**.

## Work Register
The IND public register for the residence purposes "work" and "highly skilled
migrant" (kennismigrant). Presence means the organisation is a recognised sponsor
for work-related residence — the register does not distinguish HSM from other work
purposes, so we never claim "HSM sponsor", only "recognised sponsor (Work)".

## KvK Number
8-digit Dutch Chamber of Commerce (Kamer van Koophandel) registration number.
The canonical identity of a company. A KvK match is identity-grade; a name match
is always a guess.

## Registered Name vs Trade Name
The register lists **registered** legal names ("Adyen N.V."). Companies commonly
go by **trade names** ("Adyen"). This gap is the main source of false negatives.

## Candidate Match
The unit of answer: a register entry plus match type and score. The server returns
ranked candidates and never a yes/no verdict — judging whether a candidate *is*
the queried company is the AI client's job.

## No-Match
An empty candidate list. Means "not found under that string", never "cannot
sponsor". Always relayed with the trade-name caveat.

## Snapshot
An immutable copy of the register as of one IND publication date. Snapshots
accumulate from first deployment; earlier history is unknowable.

## Register Date
The "last updated" date IND prints on the page — the data's own timestamp, distinct
from when we scraped it. Freshness is always judged against the register date.

## Staleness
Register date older than expected for a monthly-updated source (45 days), or the
scraper failing repeatedly. Stale data is still served, flagged, never hidden.
