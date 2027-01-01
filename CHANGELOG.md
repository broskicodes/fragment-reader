# Changelog

## Unreleased

- Show each entry’s original Mac calendar day across time zones. Publishing and editing times stay separate.

- Require a fresh, deliberate gesture at the end of a fragment. Small nudges and leftover momentum stay on the same page.
- Added Vercel Functions, a Turso database adapter and daily cleanup. Hosted data starts empty and stays separate from local preview.

- Fixed losing previous pages on refresh after an edit. Refresh also retains **Read again** and your position in unchanged pieces.
- Returned to 20% above and below the reading area on typical screens. Shorter screens give more room to the writing. A fading edge and **Keep reading** button indicate more text. Each piece remembers its scroll position while navigating the feed.
- Documented automatic local publishing and inline confirmation in Fragments 0.3.1.
- Gave each written paragraph a clear gap, preserved extra blank lines and loosened the line spacing. The reading column is slightly narrower on large screens.
- Removed the sunrise illustration. Moved the date to the top left and Like and Share to the bottom right.
- Switched development and built preview to one persistent local collection. Fixtures live in tests. Explicit `npm run import:local` copies missing nonempty saved entries once and preserves their original dates.
- Started the `reading-v2` reporting period. Activity is measured from the first view by default, with earlier refusals and Global Privacy Control honored silently. Removed the prompt and switch. No backfill or ranking changes.

## 0.1.0 · First implementation

- Added a mobile reader, stable links, natural long-form scrolling, dark mode and adjustable type. Like and Share work without an account.
- Built the published-snapshot API for Fragments 0.3.0 with separate author credentials and revision checks.
- Added reader-1 ranking with facets-1 text analysis, local feature extraction and optional model enrichment.
- Added opt-in, pseudonymous measurement, versioned ranking comparisons, private reporting and a recommendation inspector.
- Added deterministic fixtures, WebKit checks and logs for decisions, experiments and unresolved questions.

The production rollout, audience study and live model comparison remain open. The archive and replies are deferred.
