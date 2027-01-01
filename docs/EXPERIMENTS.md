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

The current reporting period is `reading-v2`. The default `CONTROL_PERCENT` is zero. To run a comparison, define a distinct `EXPERIMENT`, freeze the control percentage and versions, and set a reading window, evaluation date and minimum sample plan before assignment. The browser hashes its local ID with the experiment name to assign a variant.

A candidate primary measure is the share of participating browser IDs with a new like. Include all recorded impressions for assigned groups. Review skips, rereads, completion, repeat visits and catalog changes alongside it. Use the [dashboard definitions](METRICS.md). If group counts are sparse, report uncertainty and keep the result open. Separate reasons or score bands can suggest hypotheses but cannot establish causation.

For each run record the date range, deployed revision, algorithm, analysis and catalog versions, assignment, inclusion rules, counts, missing data, guardrails, interpretation, decision and follow-up. Keep raw events and private exports outside Git.

## E05 · Reader and publishing verification · 0.1.0

- The full test run passed 41 tests including the 14 reading-session checks. The first four suites above account for 27 of these tests.
- WebKit exercised 390 × 844, 320 × 568 and 1360 × 890 viewports. An early page-turn implementation could pass the final lines of an oversized piece. The revised navigation stops there first. The original regression test also covered stable backscroll, a shared URL handed to a test double, opt-in reporting, reload, theme switching and dashboard login and locking.
- The Cloudflare bundle passed a dry run and the local D1 emulator exercised create, update, feed, checkpoint consolidation and aggregate counts. This does not test hosted limits, provider credentials or model quality.
- The native 0.3.0 transport round trip against a temporary local server preserved Unicode and link identity and rejected a stale update. The separate app suite passed 22 tests. The Keychain sheet and a second physical Mac still need hands-on verification.

The original opt-in invitation appeared after the opening piece. Early exits were especially likely to be absent from those reports. Keep those observations separate from E06.

## E06 · Reporting and layout change · Verified locally

The default label `reading-v2` separates the new collection policy from the initial `baseline`. It is a measurement boundary. Scoring remains at `reader-1` and text analysis at `facets-1`. No randomized comparison or improvement in reader outcomes is implied.

- All 45 automated tests passed. The session tests cover default reporting without history replay, legacy preferences, Global Privacy Control, local personalization when reporting is suppressed, and failed delivery.
- WebKit at 320 × 568, 390 × 844 and 1360 × 890 opened the reader from an old local sample URL. It checked the first checkpoint, delivery to the private report, date and action placement, like state and share targets across backscroll. With large type, the final line remained reachable above the controls. Separate browser sessions with a saved refusal or Global Privacy Control sent no impression requests.
- Temporary journal tests covered word and line break preservation, original dates, skips, transaction rollback, repeated import and revision-safe updates. The Worker dry run and local D1 tests passed with synthetic data. Physical phone testing and hosted traffic remain unverified.
- Review the first-position share of recorded views before interpreting changes in overall engagement. Reporting coverage, presentation and the source of local writing changed together. Raw before-and-after differences cannot identify a ranking effect.

## E07 · Paragraph spacing · Verified locally

- The previous renderer showed the test passage as one text block. The new regression expected three paragraphs and found zero paragraph elements before the change.
- With [D11](DECISIONS.md), the same WebKit test passed at 320 × 568, 390 × 844 and 1360 × 890. It checks the original text including CRLF, LF and indentation, then measures the gaps after a single Return and a blank line. Large type still lets readers reach the last line before advancing. All 45 automated tests also passed.
- These checks establish layout behavior. The author’s assessment of the reading experience is still the main signal. Extra space changes how far readers have to scroll, which can affect coverage and completion estimates independently of recommendation quality.

## E08 · Reading boundaries and local publishing

- In a Chromium touch simulation, a fast swipe near the bottom of an oversized article in a single scroll area carried the reader into the next article. An extra end snap point still let the swipe through. Containing the inner scroll prevented the next gesture from advancing. Native scrolling inside the article with ordinary scroll chaining stopped at the final lines and advanced on the next gesture.
- The phone test in [swipe.ts](../tests/swipe.ts) checks scrolling within a long piece, a fast swipe near the end, a new swipe to advance and a reverse swipe restoring the previous position. WebKit checks the reading margins, button changes, keyboard navigation, large type and the final line at 320 × 568, 390 × 844 and 1360 × 890. These are browser tests with synthetic text. Physical iPhone behavior remains unverified.
- A native integration check used the Mac publisher and local credentials created for an isolated SQLite server on a separate port. A single click followed by five seconds left the feed empty. Two clicks created one piece. A confirmed update preserved its ID and returned the exact edited text at revision two.
- Monitor accidental transitions and whether longer pieces get finished. The smaller visible area changes coverage and scrolling effort, so shifts in completion alone cannot measure ranking quality.

## E09 · Larger vertical margins

WebKit verified centered top and bottom margins of at least 20% of the screen height within a pixel at 320 × 568, 390 × 844 and 1360 × 890. The final line remained reachable with large type. Chromium's touch test passed for the shorter reading area, including the pause at the bottom and a return swipe. These checks cover navigation and layout. They do not measure reader preference.

## E10 · Responsive reading margins

The WebKit layout test checked the space above and below a long fragment at five viewport heights. Both margins were within one CSS pixel of the targets below. The final line stayed reachable at large type, and the Chromium touch test passed for advancing and returning to a piece.

| Viewport height in CSS pixels | Each margin in CSS pixels |
| --- | --- |
| 568 | 93 |
| 667 | 133 |
| 830 | 199 |
| 844 | 203 |
| 890 | 214 |

These are browser checks using synthetic text. Whether the additional space improves reading comfort remains a matter for reader feedback.

## E11 · Refresh, backscroll and 20% margins

Three regression cases failed on the previous build and passed after D16. They covered a changed catalog with a removed piece, a reload during **Read again**, and recovery from a single saved page. In WebKit, after an edit and again after loss of browser history state, the revised piece opened and the previous liked piece remained reachable. Reloading from the earlier piece preserved forward navigation. A confirmed reset opened the feed at the start.

With synthetic text at large type, the restored scroll fraction was within 2.5 percentage points of the saved position. At heights of 568, 667, 830, 844 and 890 CSS pixels, WebKit measured each margin within one pixel of 93, 133, 166, 169 and 178 pixels respectively. Chromium touch swipes still advanced and returned. These checks cover simulated devices. Recheck on physical phones if toolbar or font changes cause a jump.

## E12 · Deliberate turns at the boundary

The starting build relied on native scroll chaining at an edge. The author experienced accidental advances. In the revised Chromium test a fast fling stopped with the final lines in view. A 40 px touch nudge in each direction stayed on the same page. A large swipe moved between pieces and returned to the saved offset. A wheel event that reached the end followed by seven decreasing deltas did not turn a page. After a pause, 40 px stayed put and 240 px advanced one piece. WebKit navigation and layout checks passed at five sizes. These are synthetic events. Test actual trackpad and phone comfort with the author before changing thresholds again.

## E13 · Vercel storage compatibility

A disposable in-memory libSQL database started with an empty feed. Reapplying the initial schema preserved a publication. An edit retained its ID, a stale write returned 409, and three deliveries of one impression produced one view and one like. The cron credential could expire old events while preserving the publication. Public and cross-role requests could not read private data. This test exercises the Vercel handler locally. Hosted routing, production secrets, GitHub deployment integration and the Mac's live destination require separate verification.

## E14 · Authored calendar day

Two regression tests failed on the earlier publisher because it ignored creation dates. The new checks exercise a leap day, invalid dates, missing legacy fields, a client travelling across time zones and a later edit from an older client. The display formatter returned the same writing day with Los Angeles and Kiritimati as the default time zones. Repeated libSQL migrations retained IDs, timestamps, revisions and text. The Worker passed the D1 round trip. After restoring the temporary browser runtimes, WebKit passed at all five viewport sizes in Los Angeles and Kiritimati time zones. The visible day, HTML date and accessible label agreed. Chromium passed touch and wheel checks. The reader suite passed 58 tests and the Mac suite passed 29. The production check matched the published IDs to their Mac receipts and confirmed the returned dates. An independent comparison verified that text, IDs, revisions, publication times, edit times and ordering stayed identical. No test writing was published.
