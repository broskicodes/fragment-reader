# Experiment log

The initial build has no live reader outcomes or validated production model results. Keep simulated checks, editorial judgments and actual reader measurements separate.

## E01 · Local ranking checks · Completed on fixtures

**Question.** Can the personalized policy preserve obvious subject matches and also surface thematic connections across settings?

**Method.** The [ranking tests](../tests/recommend.test.ts) compare `reader-1` against its subject-only variant using `facets-1` local analysis. Each invented triple has a liked starting piece and two choices. Fifty deterministic seeds vary tie-breaking and balance which alternative appeared more recently. The unit of editorial evidence is one triple. Six triples do not represent 300 reader judgments.

**Observed.** Both policies chose the intended match for all seeds on three straightforward subjects. For memory across settings, the personalized variant chose it 36 of 50 times and the control chose it zero times. For a habit persisting after loss, both struggled. The counts were 7 and 0. The complete breakdown is in [recommendations](RECOMMENDATIONS.md).

**Decision.** Retain both policies and the difficult example. Leave the initial weights provisional. Test fresh pieces before changing dictionaries or claiming any benefit to readers.

## E02 · Delivery and measurement checks · Completed locally

Run these suites from the repository root.

```sh
node --import tsx --test tests/api.test.ts tests/analysis.test.ts tests/metrics.test.ts tests/recommend.test.ts
```

The initial run passed all 27 tests across these four files. They cover simulated model responses and failure, publication conflicts, delayed analysis, feed ordering, checkpoint retries, aggregate privacy, UTC dates and expiry. The tests use synthetic text, in-memory SQLite and model doubles. Real D1 behavior, live AI quality and reader satisfaction remain unverified.

## E03 · Blind comparison · Proposed

Select unseen published pieces. Hold out entire starting pieces from tuning. Compare local and enriched matches under identical histories. Hide the method labels and randomize presentation order. Ask separately which feels closer and which the participant would like to read next. Accept ties and neither. Report counts by relationship, order, overlap and individual disagreement. Keep the simpler approach if added analysis gives no repeatable benefit.

## E04 · Reader experiment · Proposed, disabled by default

The baseline sets `CONTROL_PERCENT` to zero. To run a comparison, define a distinct `EXPERIMENT`, freeze the control percentage and versions, and set a reading window, evaluation date and minimum sample plan before assignment. The browser hashes its local ID with the experiment name to assign a variant.

A candidate primary measure is the share of participating browser IDs with a new like. Include all recorded impressions for assigned groups. Review skips, rereads, completion, repeat visits and catalog changes alongside it. Use the [dashboard definitions](METRICS.md). If group counts are sparse, report uncertainty and keep the result open. Separate reasons or score bands can suggest hypotheses but cannot establish causation.

For each run record the date range, deployed revision, algorithm, analysis and catalog versions, assignment, inclusion rules, counts, missing data, guardrails, interpretation, decision and follow-up. Keep raw events and private exports outside Git.

## E05 · Reader and publishing verification · 0.1.0

- The full test run passed 41 tests including the 14 reading-session checks. The first four suites above account for 27 of these tests.
- WebKit exercised 390 × 844, 320 × 568 and 1360 × 890 viewports. An early page-turn implementation could pass the final lines of an oversized piece. The revised navigation stops there first. The regression test also covers stable backscroll, a shared URL handed to a test double, opt-in reporting, reload, theme switching and dashboard login and locking.
- The Cloudflare bundle passed a dry run and the local D1 emulator exercised create, update, feed, checkpoint consolidation and aggregate counts. This does not test hosted limits, provider credentials or model quality.
- The native 0.3.0 transport round trip against a temporary local server preserved Unicode and link identity and rejected a stale update. The separate app suite passed 22 tests. The Keychain sheet and a second physical Mac still need hands-on verification.

Initial impressions before opt-in are absent from reports. The inline invitation appears after the opening piece. Visitors who stop at the opening are especially likely to be missing. Avoid estimating a site-wide first-page exit rate from these reports.
