# Decision log

This log preserves the original choices and subsequent revisions. For a future change, add a dated entry with the affected version, evidence, expected effect, tradeoff and condition for revisiting it. Link the corresponding [experiment](EXPERIMENTS.md) and preserve previous decisions.

## D19 · Show the day the author wrote each piece · 2027-01-01

The server assigned the same display date to pieces published in a batch. The Mac now captures the entry's original calendar day in its local time zone at confirmation. Store it as `writtenOn` so everyone sees the same day. Keep publication recency for ranking and track edits independently. Later updates fill missing dates but preserve known ones, including when the author travels. Revisit if the author needs to edit the original date. See [E14](EXPERIMENTS.md).

## D18 · Hosting under the author's account · 2026-12-31

Use the author's Vercel project linked to their GitHub repository and a separate Turso database. This preserves SQLite queries, ownership and deployment controls. Publishing starts empty and requires explicit confirmation for every piece. Keep the local preview independent. Vercel runs the existing local feature analysis. Revisit semantic enrichment if the relevance tests warrant the cost. See [E13](EXPERIMENTS.md).

## D17 · Intentional page turns · 2026-12-31

The author found it too easy to leave a long piece accidentally. Retain native movement within each article and require a new outward gesture at its boundary. Initially use 180 ms of quiet between wheel bursts and 120 CSS pixels of travel. A touch swipe must travel 20% of the reading window, clamped to 72–110 pixels. Taps and keys remain available. Revisit if readers get stuck or skip the ending. See [E12](EXPERIMENTS.md).

## D16 · Refresh and reading margins · 2026-12-31

An edit could invalidate the whole reading sequence, leaving the current page stranded because recommendations skip previously seen pieces. Match the sequence by stable public ID across catalog changes and back it up within this tab. If an older build lost the order and saved only one piece, recover earlier pieces from last-viewed times. Revisits can make the reconstructed order approximate. Revisit if large collections make restoring the sequence slow or storage limits become an issue.

After comparing D15 with D14 the author preferred 20% above and below the writing. Restore that target while keeping the narrower margins on short screens and the maximum reading height on tall ones. Recheck if type or controls change. See [E11](EXPERIMENTS.md). Scoring and reporting versions are unchanged.

## D15 · Responsive reading margins · 2026-12-31

The author asked for more open space on the current display and flexibility on smaller screens. Aim for 24% above and below the reading area at around 830 CSS pixels tall. On shorter screens, gradually give more height to the writing so that paragraphs remain easy to follow. Keep the 40rem maximum and room for the controls. This supersedes the fixed proportions in D14. See E10 in the [experiment log](EXPERIMENTS.md).

## D14 · More space around long pieces · 2026-12-31

After trying D12, the author wanted larger top and bottom margins. The initial centered reading area used up to 60% of the viewport height or 40rem, whichever is smaller. This leaves about one fifth of the screen above and below the text on phones. Keep the type, line spacing, controls and swipe behavior unchanged. Revisit if the shorter area makes large text cumbersome to navigate.

## D12 · Scrolling long pieces · 2026-12-31

The author wants margins and an obvious indication that more text is available. The initial design capped the reading area at 72% of the dynamic viewport height or 46rem, with extra clearance for controls on shorter screens. A fading lower edge and **Keep reading** identify overflow. The cue advances the text in overlapping steps and changes at the end.

Each article scrolls natively inside a vertically snapping feed. Browser gesture handling preserves momentum and allows the next swipe at the boundary to reach the feed. Backtracking preserves the article's position. The first prototype with a single scroller could skip the last lines on a fast swipe. See [E08](EXPERIMENTS.md). Check this behavior on physical phones before assuming identical gesture handling in every browser.

## D13 · Local publishing · 2026-12-31

The author wants to send the active piece without entering connection details or leaving the editor. The Mac client reads the local publisher key for the fixed loopback destination only. It can check the selected entry there without transmitting draft text. Two clicks within five seconds confirm the snapshot. Cancel pending confirmation on a draft change or loss of focus. The API still checks the expected revision on every write. Revisit the default destination when there is an approved hosted site.

## D11 · Paragraphs and reading width · 2026-12-31

The author found the page dense. A single Return had the same visual weight as a line wrap. Render each nonempty authored line as a paragraph, with a 1em gap and an extra 0.75em per blank line. Preserve the source text and indentation. Let the browser wrap each paragraph at the selected text size.

Use a 1.68 line height, normal letter spacing, slightly lighter type and a 26em column on larger screens. Long pieces can require more scrolling. See [E07](EXPERIMENTS.md) for the checks. Revisit spacing if short lines such as verse feel disconnected. The stored text, ranking and reporting policy are unchanged.

## Reader layout and reporting · `reading-v2` · 2026-12-31

These changes follow author direction. See [E06](EXPERIMENTS.md) for local checks and open measurement questions. The ranking and analysis versions remain unchanged.

| ID | Choice and rationale | When to revisit |
| --- | --- | --- |
| D08 | Remove the sunrise and place the date at the upper left and Like and Share at the lower right. This reserves the central area for the writing. | Check the first and final lines of long pieces with large type, small screens and mobile safe areas. |
| D09 | Use one persistent loopback collection for development and preview. An explicit one-time local import copies missing nonempty entries with their original dates. Test fixtures stay isolated. D02 still governs hosted publication. | Review the import policy if the author needs subsequent edits to transfer automatically. Avoid exposing the local database or its contents. |
| D10 | Replace D06’s opt-in prompt with default reporting from the first view. Honor a prior refusal or browser Global Privacy Control silently. Keep local ranking, deduplication and aggregate reports. Use a distinct measurement period because observed traffic now includes more opening views. | Review disclosures and applicable privacy requirements before public deployment. Compare only periods with compatible reporting rules. |

## Initial implementation

| ID | Choice and rationale | When to revisit |
| --- | --- | --- |
| D01 | Start with a finite, mobile-first reading sequence, private likes and link sharing. Keep every visited position stable for backscroll. Archive and replies are deferred. | Watch for readers losing their place or struggling to finish long pieces on phones. |
| D02 | Publish a selected snapshot from the Mac. Separate public IDs from journal UUIDs and check revisions on each write. This keeps drafts private, links stable and stale edits recoverable. | Revisit if multiple publishing clients need a richer conflict workflow or the author needs retraction. |
| D03 | Calculate relationships once per catalog and rank on the reader's device. This supports a first reader with no shared interaction history. The catalog contains every public piece, with a quadratic number of pairwise scores. | Measure cold build time, memory and mobile transfer size as the collection grows. |
| D04 | Retain separate subject, theme, tone, style and length scores. Use local features immediately and enrich published snapshots when configured. The subject-only variant provides a simpler comparison. | Test whether additional dimensions improve choices on unseen writing. Local cues struggle with subtle themes. |
| D05 | Use explicit likes as the strongest signal. Limit passive evidence, compare favorites with actual exposures and reserve some slots for discovery. A single action has several plausible interpretations. | Review false skips on short pieces, monotonous sequences and sensitivity to changes in reading pace. |
| D06 | Original reporting policy, superseded by D10. Keep personalization local and centralize opt-in measurements. Store one evolving checkpoint per impression so duplicate deliveries cannot inflate counts. Reports contain summaries. | Audit consent, retention and data quality before launch. Voluntary reporting limits how broadly we can generalize findings. |
| D07 | Keep the dashboard with the reader and give it separate authorization. Share the ranker with the inspector so previews follow the actual decision logic. | Separate hosting if access requirements or release schedules diverge. |

See [architecture](ARCHITECTURE.md) for interfaces, [recommendations](RECOMMENDATIONS.md) for coefficients and [open questions](OPEN_QUESTIONS.md) for unresolved tradeoffs.

## Initial research

[Personalized reading speed](https://ijcai.org/proceedings/2020/418) and [viewport measurements](https://mounia-lalmas.blog/wp-content/uploads/2018/01/wsdm2016.pdf) informed the choice to track both active time and coverage. The studies address news articles. The proposed thresholds still need validation on short prose. [TikTok’s feed overview](https://newsroom.tiktok.com/how-tiktok-recommends-videos-for-you?lang=en) and [X’s published ranking implementation](https://github.com/xai-org/x-algorithm) illustrate combining several actions with novelty. Their weights are specific to their products.
