# Decision log

These choices describe the initial implementation. For a future change, add a dated entry with the affected version, evidence, expected effect, tradeoff and condition for revisiting it. Link the corresponding [experiment](EXPERIMENTS.md) and preserve previous decisions.

## Initial implementation

| ID | Choice and rationale | When to revisit |
| --- | --- | --- |
| D01 | Start with a finite, mobile-first reading sequence, private likes and link sharing. Keep every visited position stable for backscroll. Archive and replies are deferred. | Watch for readers losing their place or struggling to finish long pieces on phones. |
| D02 | Publish a selected snapshot from the Mac. Separate public IDs from journal UUIDs and check revisions on each write. This keeps drafts private, links stable and stale edits recoverable. | Revisit if multiple publishing clients need a richer conflict workflow or the author needs retraction. |
| D03 | Calculate relationships once per catalog and rank on the reader's device. This supports a first reader with no shared interaction history. The catalog contains every public piece, with a quadratic number of pairwise scores. | Measure cold build time, memory and mobile transfer size as the collection grows. |
| D04 | Retain separate subject, theme, tone, style and length scores. Use local features immediately and enrich published snapshots when configured. The subject-only variant provides a simpler comparison. | Test whether additional dimensions improve choices on unseen writing. Local cues struggle with subtle themes. |
| D05 | Use explicit likes as the strongest signal. Limit passive evidence, compare favorites with actual exposures and reserve some slots for discovery. A single action has several plausible interpretations. | Review false skips on short pieces, monotonous sequences and sensitivity to changes in reading pace. |
| D06 | Keep personalization local and centralize opt-in measurements. Store one evolving checkpoint per impression so duplicate deliveries cannot inflate counts. Reports contain summaries. | Audit consent, retention and data quality before launch. Voluntary reporting limits how broadly we can generalize findings. |
| D07 | Keep the dashboard with the reader and give it separate authorization. Share the ranker with the inspector so previews follow the actual decision logic. | Separate hosting if access requirements or release schedules diverge. |

See [architecture](ARCHITECTURE.md) for interfaces, [recommendations](RECOMMENDATIONS.md) for coefficients and [open questions](OPEN_QUESTIONS.md) for unresolved tradeoffs.

## Initial research

[Personalized reading speed](https://ijcai.org/proceedings/2020/418) and [viewport measurements](https://mounia-lalmas.blog/wp-content/uploads/2018/01/wsdm2016.pdf) informed the choice to track both active time and coverage. The studies address news articles. The proposed thresholds still need validation on short prose. [TikTok’s feed overview](https://newsroom.tiktok.com/how-tiktok-recommends-videos-for-you?lang=en) and [X’s published ranking implementation](https://github.com/xai-org/x-algorithm) illustrate combining several actions with novelty. Their weights are specific to their products.
