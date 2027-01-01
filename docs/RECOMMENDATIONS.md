# Choosing the next fragment

The working hypothesis is that a reader who likes a piece might respond to its subject, its underlying observation, or its voice. A single like cannot distinguish these explanations. The reader starts with a blend of signals and adapts as the evidence grows. Reader preference is still unmeasured.

| Version | Source | Change boundary |
| --- | --- | --- |
| `facets-1` | [Analysis](../server/analysis.ts) and [local features](../server/local.ts) | Models, prompt, feature definitions and scaling |
| `reader-1` | [Ranking](../src/recommend.ts) | Signal interpretation, weights, candidate selection, tie-breaking and diversification |
| `reading-v2` | [Measurement policy](METRICS.md) | First-view reporting and coverage. Ranking weights stay unchanged. |
| Catalog | [Storage](../server/storage.ts) | Published revisions and their current analysis, including background upgrades |

Record any change that can reorder two candidates. Increment the affected version and rerun the probes below. A change in feature definitions requires rebuilding stored analyses before treating the entire library as comparable. Never mix unversioned experiments in a report.

## Publishing and analysis

The hosted service analyzes only explicitly published text. The local import computes features on the Mac from the entries copied into the private preview. Local features are available immediately. When an AI binding is enabled the worker requests [structured output](https://developers.cloudflare.com/workers-ai/features/json-mode/) from [Llama 3.3 70B](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) and embeds the text and validated themes in a single [BGE-M3](https://developers.cloudflare.com/workers-ai/models/bge-m3/) request. For texts longer than 6,000 Unicode code points the AI sees 2,000 from each of the opening, middle and end. The local features use the whole piece.

An extracted theme requires an exact supporting quote in the sample. A quote verifies provenance only. The interpretation can still be wrong. The schema permits unknown tone or form and an empty theme list. Invalid extraction can fall back to subject embeddings alone. Failed embedding requests leave local analysis in place. The service checks the revision before applying an upgrade. Model calls are unnecessary during scrolling.

### Pairwise scores

The server compares each pair once and makes the same five scores available in both directions. The public index excludes embeddings, model commentary and quote evidence.

| Dimension | Local estimate | With compatible AI output |
| --- | --- | --- |
| Subject | Cosine of TF-IDF term vectors with a second estimate blending 54% topic overlap and 46% lexical overlap. Keep the higher. | 83% text embedding cosine, 17% local subject estimate. |
| Theme | Half the overlap of English motif groups. | When both sides have themes, 90% best theme embedding cosine and 10% motif overlap. |
| Tone | 40% overlap of tone cues. | When opening or ending matches, 75% fraction of matching endpoint tones and 25% local cues. Unknown never matches unknown. |
| Style | Sentence rhythm, line breaks, questions, exclamations, pauses, quoted speech and pronouns. Penalize distance and discount short samples. | If both forms are known, blend 65% rhythm with 35% form agreement. |
| Length | Ratio of the shorter to longer word count after adding one to each. | Same. |

Overlap above is the intersection size divided by the geometric mean of the two set sizes. Missing sets give zero evidence. Vocabulary is limited to 256 frequent content terms per fragment. Counts for the length comparison use Unicode letter and number runs, so punctuation can split contractions. The local dictionaries cover a narrow range of English subjects. Irony, negation, unfamiliar topics and other languages are weak points. The style features make no claims about author identity.

High background similarity can drown out useful differences. Group pairs by available evidence (local, embedded, or both with embedded themes). For each dimension in each group, estimate the background as the total score divided by the number of pairs plus eight. Subtract it from each score and divide by the larger of 0.28 or one minus that background. Clamp to 0–1 and round to three decimal places. The extra eight reduce correction for small samples. A zero can mean absent evidence or below-average resemblance. Values are relative to the catalog and can change after a publication.

The graph is quadratic. The cache saves repeat computation within one worker instance. Check feed payload, cold CPU time and peak memory as the library grows. If necessary retain a bounded neighbor set **per dimension**, so a strong stylistic match survives even when its subject is distant.

## Reader-specific ranking

### Feedback

Each distinct public ID contributes at most one anchor. A like sets strength to 1. Removing a like restores any other evidence. Otherwise use the larger of 0.44 for a share or 0.56 for a qualified reread, plus up to 0.18 from measured engagement. The deliberate component halves every 60 days and the weaker reading signal halves every seven days since last viewed. A share indicates a handoff or copied link. A reread requires more than one qualified read. The implementation keeps the 48 strongest anchors over 0.01, breaking ties by recent exposure.

### Adapting the weights

The initial weights are **37% subject, 31% theme, 15% tone, 13% style, 4% length**. These are hypotheses. The semantic control uses subject alone, including in its repetition and skip penalties. Without AI the control measures lexical and topic resemblance.

The personalized variant starts adapting after at least three distinct likes and two other viewed pieces. For up to 32 recent favorites and 64 other exposures, compare average pair similarity between favorites with average similarity between favorites and other exposures. The difference for each dimension changes its weight. Multiply the difference by three, clamp between −0.7 and 1.8, then scale by n / (n + 6), where n is the smaller group size. Apply that fractional change to the initial weight and normalize all five to sum to one. This makes a repeated trait more influential when it is unusually common among favorites. A view without a like supplies context. It does not establish dislike.

### Selecting one item at a time

1. Exclude IDs already in the session sequence. Put unread candidates before older views. An ordinary first visit starts with the latest publication. A direct link bypasses that choice.
2. Compute the weighted similarity to each anchor and multiply by its strength. Use 80% of the strongest match plus 20% of the runner-up. This preserves distinct interests and rewards corroboration.
3. Discount repetition against the previous three pieces, reducing influence by a factor of 0.65 at each step back. Use the maximum resemblance, with an extra 30% emphasis on subject. Two or more distinct, recently skipped pieces in the current session add a penalty based on the second-closest skip. Likes and shares override skips.
4. Ordinary utility is 0.68 times relevance, plus 0.13 times novelty, 0.04 times reciprocal publication rank and 0.04 times seeded randomness. Subtract 0.15 times the skip penalty. Novelty is one minus the repetition score.
5. Every fifth slot with at least three unread candidates remaining gives discovery more room. Use coefficients of 0.15 for relevance, 0.22 for novelty, 0.08 for recency and 0.43 for randomness, with the same skip penalty. The seed, position and candidate ID reproduce each draw.
6. Clamp utility to 0–1. The reason identifies the leading contribution from the best anchor or a special selection such as discovery. The five recorded scores describe that relationship. They are neither calibrated probabilities nor a complete copy of reader history. Rerank only after the currently visible sequence, preserving backscroll.

The initial mix is a design choice. Do not interpret discovery as a uniform randomized sample. It still depends on history, novelty, the remaining pool and the seed. An observational correlation between a score and likes cannot establish which feature caused the response. See the [metric definitions](METRICS.md).

## Reproducible checks

Run the targeted checks from the repository root.

```sh
node --import tsx --test tests/analysis.test.ts tests/recommend.test.ts
```

The [analysis tests](../tests/analysis.test.ts) include local scoring, revision changes, bounded scores, long text, simulated model responses, bad data and fallback. The [ranking tests](../tests/recommend.test.ts) include sparse reads, multiple interests, adapting to exposures, unlike, decay, skipped content, deterministic diversity and the finite feed.

The editorial probes use six invented triples. Each has one liked starting piece, an intended next piece and an alternative. Run 50 deterministic seeds per triple with publication recency balanced. The following numbers count selections of the intended piece. Each row represents a **single writing example**, regardless of how many seeds are used.

| Intended connection | Personalized | Subject only |
| --- | ---: | ---: |
| Flying | 50 / 50 | 50 / 50 |
| Sea | 50 / 50 | 50 / 50 |
| Office | 50 / 50 | 50 / 50 |
| A habit surviving change | 7 / 50 | 0 / 50 |
| Questions and uncertainty | 50 / 50 | 27 / 50 |
| Memory across settings | 36 / 50 | 0 / 50 |

These results use the local fallback. The habit probe exposes a failure. A road and house attract a stronger lexical match than setting an extra place after a loss. Keep this case visible. Compare the enriched system on additional held-out examples before revising the heuristic. Live model performance and real reader preferences remain untested.

The next useful human test is to hide which algorithm chose each candidate. Ask separately which feels closer and which the reader would like to read next. Allow ties and neither. Preserve unused starting pieces for validation, and record disagreements and small denominators. A later randomized experiment can evaluate reader outcomes once reporting coverage and sample size support a comparison.

## Further reading

[EmpathicStories](https://aclanthology.org/2023.emnlp-main.383/) studies emotional resonance in personal narratives. [STEB](https://aclanthology.org/2026.emnlp-main.572/) evaluates semantic and stylistic embeddings. [Instagram Explore](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/) describes retrieval from multiple past interactions. [PinnerSage](https://cs.stanford.edu/people/jure/pubs/pinnersage-kdd20.pdf) addresses multiple interests. [Maximal marginal relevance](https://www.cs.cmu.edu/~jgc/publication/The_Use_MMR_Diversity_Based_LTMIR_1998.pdf) motivates the recent-item penalty. These sources explain the design choices. None establishes the best coefficients for this collection.
