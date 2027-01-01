# How Fragments could choose the next piece

**Design for review** · The examples are invented. No journal entries were read or analyzed. The proposed weights and behavior still need testing with readers.

> Historical proposal. The archive and replies were deferred. The author controls cover publication and updates. The initial opt-in policy was superseded by first-view reporting in `reading-v2`. Current local preview imports are explicit and stay on the Mac. See the [decision log](DECISIONS.md), [measurement policy](METRICS.md) and [ranking design](RECOMMENDATIONS.md).

## The first decision

Suppose a reader likes this fragment.

> I sold the plane in June. Every morning I still check the wind.

There are several plausible reasons. Here are three different recommendations the site could make.

| What might have caught the reader | A possible next fragment |
| --- | --- |
| Flying | On my first solo I was so thrilled to have the sky to myself that I talked to the tower all the way home. |
| A habit outlasting the life that gave it meaning | Six months after the move, I caught myself standing in the produce aisle trying to remember whether my old roommate liked pears. |
| A short, dry reversal | I took the scenic route. It was a parking lot. |

The feed can offer one of these, then try a different connection a few pieces later. If the reader likes several pieces about habits persisting after change, even across settings and writing styles, that connection becomes a better bet. A single like leaves all three possibilities open.

## 1. Describe the writing once, when it goes public

Use the exact published revision. Preserve the text and line breaks. Derive several independent descriptions for ranking. A reader never needs to see an interpretation before reading the piece.

| Dimension | How to compare two fragments | Where it can go wrong |
| --- | --- | --- |
| Subject and situation | Compare embeddings of the original texts. For long pieces also compare paragraphs, with a cap on how much one matching passage can contribute. | Two pieces can share plenty of nouns and have very different meanings. |
| Underlying theme | Ask a language model for up to two short descriptions of the tension or observation, grounded in specific lines. Embed those descriptions separately. | Vague labels like “life” will match everything. Allow no theme when the text is ambiguous. |
| Tone and emotional movement | Compare a small, consistent vocabulary of tones, intensity, and any supported change from beginning to end. | A person can write about grief with humor. The text alone cannot establish what the author or reader feels. |
| Voice and form | Combine observable features such as sentence rhythm, paragraph breaks, repetition, dialogue and point of view with optional descriptions such as scene, argument or aphorism. | A two-line piece provides little evidence about average sentence rhythm. Reduce confidence accordingly. |
| Reading commitment | Compare word counts on a logarithmic scale. Use length as a small tie-breaker when there is evidence for a preference. | Raw time favors long pieces. Simple completion rates can favor short ones. |

The closest research analogy is [EmpathicStories](https://aclanthology.org/2023.emnlp-main.383/). In a 150-person study, a model trained for empathic similarity produced a modest improvement in reported empathy over a general semantic model. Participants supplied their own stories. Our feed would start from pieces someone liked, so the result motivates a test. It does not establish that our method will improve recommendations. The [STEB benchmark](https://aclanthology.org/2026.emnlp-main.572/) also found that general semantic embeddings struggled on stylistic tasks.

**First implementation.** Try [BGE-M3](https://developers.cloudflare.com/workers-ai/models/bge-m3/) for meaning and a [structured extraction model](https://developers.cloudflare.com/workers-ai/features/json-mode/) for themes and tone. Validate the output, check any quoted evidence against the source and allow missing fields. Use the original text alone as the baseline. Test a dedicated [style model](https://aclanthology.org/2025.naacl-long.436/) only if the simpler style features miss distinctions readers care about.

For a small collection we can compare every new piece with every existing one, then refresh the links in both directions. Keep separate scores per dimension. Compare each score against ordinary pairs in the collection so that a naturally high scale or a trait common to nearly every piece cannot dominate. With very few pieces, stay conservative. There may be no close match.

Give all readers the same compact index of public IDs, dates, lengths and relationships. Keep interpretive notes and evidence out of that index. Archive topics can come from a small set of recurring, editable labels. A piece can belong to several topics. The feed can cross all of them.

## 2. Let the browser learn from the reader

Keep likes, seen IDs and a limited history of reading signals in that browser. Keep the current session separate from durable favorites. Provide a reset. Clearing site data loses this history, and a second device starts fresh. The site still receives normal requests for pages and replies.

| Reader action | Initial treatment |
| --- | --- |
| Like | Strong, lasting evidence. Undo removes its effect immediately. |
| Deliberate reread after leaving | Moderate evidence. Scrolling back past a piece is insufficient. |
| Share or copy link | Modest evidence of interest. [Share APIs vary by platform](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), so opening a sheet cannot reliably mean a message was sent. |
| Send a reply | A small signal from the action alone. A reply may express disagreement. Keep the message out of the model. |
| Spend time reading | Weak, capped evidence. Count visible text while the tab is active. Pause during sharing and replying. For longer pieces, combine time with how much of the text was on screen. |
| Move on quickly | One skip is neutral. Repeated quick passes over similar pieces can reduce their priority for this session. Never penalize a topic because a reader left the site. |

Combine signals per piece with a cap, so liking, sharing and replying to one fragment cannot count as three independent favorites. Start with a rough length-based reading estimate, then adjust toward the reader's typical pace once there are enough observations. Keep time nearly neutral on one-liners. [Personalized reading speed research](https://ijcai.org/proceedings/2020/418) and [research on visible portions of articles](https://mounia-lalmas.blog/wp-content/uploads/2018/01/wsdm2016.pdf) support testing these corrections for prose.

## 3. Pick the next unread fragment

1. **Start with a good opening.** A shared link always opens its exact piece. For a first visit to the homepage, use an author pick or the latest publication. Follow it with varied work. A shared link alone says little about a recipient's tastes.
2. **Find several paths forward.** Compare unread candidates with individual favorites and recent engaged reads. Give the strongest match most influence and a smaller bonus for support from other distinct pieces. Someone who loves both dry humor and reflective essays can keep getting each. [Instagram Explore](https://engineering.fb.com/2023/08/09/ml-applications/scaling-instagram-explore-recommendations-system/) describes combining similar items from several past interactions. [Pinterest's PinnerSage](https://cs.stanford.edu/people/jure/pubs/pinnersage-kdd20.pdf) illustrates why averaging all interests together can yield poor matches.
3. **Learn which connections matter.** Initially emphasize subject and theme, then tone and style. Only adjust the balance when different likes repeatedly support a dimension. Compare that pattern with what the reader actually saw. If most of the feed was about flying, several flying-related likes tell us little on their own. Keep adjustments small with sparse evidence. Treat this as a heuristic, since the feed itself affects what gets seen.
4. **Vary the sequence.** Use [maximal marginal relevance](https://www.cs.cmu.edu/~jgc/publication/The_Use_MMR_Diversity_Based_LTMIR_1998.pdf) to discount near-repeats of the last few pieces. When there is enough variety, try approximately one discovery in five, such as a new piece or a different subject in a familiar voice. That frequency is a starting hypothesis.
5. **Keep scrolling predictable.** Once a piece comes into view, lock its position. Rerank only the unseen tail. A long fragment scrolls naturally to its end. After the last unseen piece, offer the archive or a deliberate reread. Avoid an invisible loop.

## 4. Test the hard cases before tuning

**Test similarity and reading preference separately.** “Which feels closer?” and “Which would you rather read next?” can have different answers. Start with invented cases, then use selected published work. Hold back entire starting pieces for evaluation so tuning cannot memorize the comparisons. With a tiny library, inspect each decision and report raw counts.

| Check | Method | Decision |
| --- | --- | --- |
| Can the model see past shared nouns? | Compare a starting piece with two alternatives in random order. Vary subject, emotional turn and voice independently. Allow ties and neither. | Inspect failures by dimension. Remove unreliable features. |
| Does the reader prefer the result? | In a private preview, compare suggestions from chronological order, whole-text similarity, and the proposed method using the same reading history and unread pool. Hide which method chose which piece. | Report wins, losses, ties and overlap. Keep the simpler method if extra analysis adds no consistent benefit. |
| Does it adapt without becoming repetitive? | Replay a few fixed sessions, including two distinct interests, a change of mood, accidental swipes, an unlike, a backgrounded tab and no likes at all. | Check the next five positions, topic variety, repeated items and recovery when interests change. Replays test behavior. Only readers can judge enjoyment. |
| Does it work on a phone? | Test short and long entries, enlarged text, a shared link, backtracking, refresh, disabled storage, and a publication edited or removed mid-session. | Require stable history, readable endings and a usable feed when personalization is unavailable. |

Build a private inspection view that shows which previous piece influenced each choice, which dimension matched and what diversity changed. Keep model, prompt, index and ranking versions together so that a poor change can be reproduced and reversed. Public readers need no survey or account. Without an opt-in study or analytics, we cannot estimate a site-wide improvement.

## 5. Publish and recover cleanly

The new repository would contain the mobile site, public API, publishing API, analysis jobs and ranking tests. The existing Mac app would send only the selected snapshot through an authenticated request. Use the entry's existing ID internally, give the public page a separate permanent ID, and check the last known published revision on updates. A stale Mac should show the conflict before replacing anything.

Publish immediately. If analysis is delayed, include the piece through recency and the archive. A background job may attach results only to its matching live revision. After updates, refresh incoming and outgoing recommendations. Unpublishing removes the piece from the public page, feed, archive, indexes and site-managed caches. It cannot recall copies a reader already saved.

Replies go to one fixed destination through a server-side SMS provider. Exclude message text from application storage, logs and recommendation data. Use bot checks, a length limit, rate limits, duplicate suppression and a hard daily spend limit. [SMS providers can retain message content](https://help.twilio.com/hc/en-us/articles/223181008-Twilio-SMS-message-and-traffic-storage), so check retention settings before launch and tell readers how the message will be delivered.
