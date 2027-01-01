# Reading activity

Use `/dashboard` with the analytics token. The page keeps it in memory until you lock the dashboard or reload. Use a private device and HTTPS outside local development. All figures come from `GET /api/admin/metrics?days=30`. The server accepts 7, 30 or 90 days. These are UTC calendar days including today. Today's bucket is still filling.

## Reporting policy

The current default experiment label is `reading-v2`. The browser reports each new view from the opening piece onward unless a saved refusal or active browser Global Privacy Control signal suppresses reporting. The policy is silent, with no in-app prompt or switch. It does not backfill earlier sessions. Checkpoints can describe a relationship to an earlier piece and whether this view qualifies as a reread.

The historical `baseline` required opt-in after the opener. These periods capture different populations. Use **Performance** or the report command to separate experiment labels. Overview, fragment and position summaries pool all labels within their window. A higher share of early exits after the change could reflect broader coverage. Scoring did not change with the reporting policy.

Local preview traffic stays in the local database. It includes the author's own reading and cannot estimate audience behavior.

## How to use a report

- **Overview** shows activity by day. Hover over the chart or use its arrow keys to inspect values. Browser IDs can contribute to more than one day.
- **Performance** separates experiments, algorithms and variants. Open **Similarity and response** to compare outcomes in five similarity bands for each facet. Check feed position and selection reason for other possible explanations.
- **Fragments** lists revisions, including current pieces with no recorded views. Expand one to inspect the counts. Earlier revisions keep their own results and never inherit the current opening line. Removed publications have no public links in this report.
- **Inspector** applies hypothetical likes and quick skips in order. It shows alternatives competing for one slot using a fixed seed and today's collection. A score is a ranking value. It does not predict the probability of a like. The inspector never writes interactions. Opening an actual reader link starts an ordinary visit.
- **Export JSON** downloads the aggregate report, including daily rows and cohort breakdowns. The download omits user, session, impression and anchor IDs. It can contain opening lines from the selected collection, publication IDs and counts for groups as small as one. Local opening lines may come from a private journal. Keep it private and outside Git.

## Counting rules

The unit of analysis is one recorded impression, identified by `impressionId` in the [event contract](../src/types.ts). The server supplies the latest cumulative checkpoint for each impression, selected by increasing `sequence`. Repeated checkpoints update that observation. A view with no activity stays in the denominator. Unsent events and browsers with suppressed reporting are absent. The impression's start time determines its reporting day, including visits that cross midnight.

| Metric | Definition | Interpretation |
| --- | --- | --- |
| Readers | Distinct `readerId` values | One browser profile can represent more than one person. New devices and resets can split a person into several IDs. |
| Readers on multiple days | Distinct browser IDs present on two or more UTC dates in the selected window | Describes repeat activity within the window. It does not measure day-seven retention. |
| Sessions | Distinct `sessionId` values in the group | A session can contribute multiple impressions and appear in multiple groups. |
| Impressions | Count of unique recorded views | Includes direct opens, algorithmic selections, repeat views and quick passes. |
| Read to end | `completed` impressions divided by impressions | Uses the client’s reading estimate. Dwell time and coverage cannot verify comprehension. |
| Liked | `liked` impressions divided by impressions | A new like still present at that impression’s last checkpoint. This differs from the size of the reader's current favorites list. |
| Readers who liked | Distinct browser IDs with at least one new like divided by readers in the same group | Each browser counts once. Useful when a few long sessions dominate impression counts. |
| Shares | `shared` impressions divided by impressions | A successful share handoff or link copy. Receipt and downstream reading are unknown. |
| Skips | `skipped` impressions divided by impressions | A quick pass under the client rule. Treat a single skip as weak evidence. |
| Rereads | `reread` impressions divided by impressions | A previously completed piece that qualified as read again. |
| Median active | Median of `activeMs` across impressions, including zeroes | For even counts, the mean of the two middle values. Stored in milliseconds and displayed in seconds. |
| Mean coverage | Arithmetic mean of `coverage`, a fraction from 0 to 1 | Available in the JSON report. Short fragments can fit entirely on screen from the start. |

Rates show a dash when the denominator is zero. Likes, shares and completions can overlap. Never sum their rates. Distinct readers, distinct sessions, medians and rates cannot be summed across days or groups. Recompute count-based rates from their numerators and denominators.

## Comparing feed policies

1. Choose an experiment, window, primary outcome and guardrails before examining results. A practical first outcome is the proportion of readers who liked at least one piece. Watch skips, rereads and repeat visits alongside it.
2. Check the recorded algorithm, assigned variant, sample sizes and the number of catalog versions. Record changes to publication mix, traffic source or logging. A new algorithm or altered event definition warrants a new version.
3. Start with all recorded exposures in each assigned group. Excluding `latest` and `direct` is a separate diagnostic. This restriction can change who is represented if one group is more likely to continue reading.
4. Avoid treating multiple impressions by the same browser as independent trials. With little traffic, report raw counts and unresolved questions. Comparing different date ranges alone cannot isolate ranking changes.
5. Keep observations, follow-up decisions and known limitations in the experiment log. Test the report with `node --import tsx --test tests/metrics.test.ts` after changing it.

Selection reason and position summaries pool all variants. Positions use the first slot, slots 2–3, slots 4–7 and slot 8 onward. Similarity bands use only recommended impressions with a selected anchor, the earlier piece that most influenced the recommendation. A score of zero gets its own bucket because text analysis can lack sufficient evidence. Positive scores fall into (0, 0.25], (0.25, 0.5], (0.5, 0.75] and (0.75, 1]. Each impression contributes once to each dimension. Similarity, feed position and subject can all be correlated. A difference between bands suggests an experiment to run.

The [server aggregation](../server/metrics.ts) is the canonical definition of each summary. It is designed for a small collection and limited traffic. Measure report latency and row volume before expanding the reporting window. If sampling or capping becomes necessary, make that visible in both the API and dashboard.
