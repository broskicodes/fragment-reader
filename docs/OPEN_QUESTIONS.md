# Open questions

Track a specific uncertainty, the smallest useful check and the decision it would change. Move resolved items into the [decision log](DECISIONS.md) with supporting [evidence](EXPERIMENTS.md).

| Question | Check | Possible change |
| --- | --- | --- |
| Do cross-topic recommendations feel connected to a human reader? | Run E03 with short pieces that share imagery but differ in meaning, then reverse the pairing. Include ambiguous and ironic writing. | Adjust evidence requirements or drop unreliable dimensions. |
| Does reading time help on a one-line piece? | Compare short and long examples under deliberate pauses, interruptions and quick swipes. Inspect coverage, skips and completion alongside explicit likes. | Revise the time floor or reduce passive influence. |
| Does the fifth-slot discovery rule improve variety? | Replay a narrow and a varied reading history against the same catalog. Inspect neighboring pieces and ask readers about repetition. | Adapt discovery frequency to collection size and recent behavior. |
| What happens to past likes after substantial edits? | Compare typo fixes with full rewrites under the same public ID. Check recommendations and revision-level reports. | Discount old preferences after major changes while keeping links stable. |
| How much does first-view reporting change the observed traffic mix? | Separate `reading-v2` from the historical opt-in period. Review opening views, returning IDs, delivery losses and traffic mix. Suppressed browsers remain unobserved. | Set a fresh baseline and retain qualitative review if evidence is sparse. |
| Can readers reach the last line without the corner controls covering it? | Check long paragraphs, large type and short displays. Test the touch targets and mobile safe areas. | Adjust bottom spacing and placement without adding visual clutter. |
| How should later edits to a locally imported piece be handled? | Check whether explicit updates meet the author's needs. Verify preservation of existing entries during repeated imports. | Keep imports insert-only unless the author requests a separate reconciliation workflow. |
| When should the complete relationship index change? | Measure cold Worker time, response bytes and device memory at increasing catalog sizes. Replay rankings with bounded neighbors per dimension. | Keep a smaller index if it preserves valuable matches. |
| How should publication removal work? | Define the author's expectations for old links, report rows and stale copies before enabling retraction. | Add an explicit withdrawal workflow if needed. |
