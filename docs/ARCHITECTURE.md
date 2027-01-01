# Architecture

One React application serves the mobile reader at `/`, shareable pages at `/f/{id}` and the private dashboard at `/dashboard`. The [entry point](../src/main.tsx) loads the appropriate interface. Both use the same [TypeScript contracts](../src/types.ts) and [HTTP API](../server/api.ts). The native Mac publisher lives in the separate Fragments project.

## What crosses the network

| Request | Access | Purpose |
| --- | --- | --- |
| `GET /api/publish/{entryUUID}` | Publisher token | Look up the latest public snapshot by the Mac entry's stable UUID. A 404 means unpublished. |
| `PUT /api/publish/{entryUUID}` | Publisher token | Submit text and expected revision. Zero creates a publication. Updates require the current revision. |
| `GET /api/feed` | Public | Return the published collection, pairwise scores, catalog version and experiment settings. |
| `POST /api/impressions` | Public write, reader opts in | Send one cumulative checkpoint of a visible impression. |
| `GET /api/admin/metrics?days=30` | Dashboard token | Return grouped report data for 7, 30 or 90 UTC calendar days. |

Publisher and dashboard credentials are separate bearer tokens. The credentials belong outside the repository. The dashboard interface can load without a token. The report cannot.

## Publication lifecycle

1. The Mac sends the selected snapshot on an explicit publish or update. The public page gets an independent ID. Revisions retain the public link and original publication date. The database checks the expected revision within the write. On a 409, fetch the latest snapshot before asking the author to reconcile the change.
2. [Storage](../server/storage.ts) records the latest text and local analysis together. If the AI binding is configured, [analysis](../server/analysis.ts) sends a sample of the published text for structured extraction and embeddings. A delayed job can apply its results only to the corresponding pending revision. Incomplete enrichment remains retryable.
3. A feed request hashes the public records and analyses to detect changes. The server builds or reuses an in-memory similarity index for that catalog. The public response omits the Mac UUID, model output and underlying vectors. All published texts are available to anyone who requests the feed.

## Reading and measurement

The [reading session](../src/reading.ts) keeps per-browser preferences, a pseudonymous ID, likes and reading signals locally. [Ranking](../src/recommend.ts) chooses the next unseen piece from the catalog. The session preserves the sequence already shown. A fresh shared link opens its target. The [recommendation notes](RECOMMENDATIONS.md) explain the scoring and current limitations.

The initial completion rule requires at least 90% text coverage and 65% of estimated reading time. That estimate has a 2.4-second floor and starts at 225 words per minute. After five eligible reading samples, the estimate gives 60% weight to the reader's median pace. A transition under 1.3 active seconds counts as a skip only for a piece of at least 12 words without a like, share or completion. These thresholds are hypotheses. Record any change alongside the algorithm and measurement versions.

Sharing activity is off until the reader opts in under **Aa**. The client sends checkpoints for opted-in views, including the recommendation reason, any earlier piece used as an anchor, and interaction measurements. It does not transfer the entire local history. Server validation limits the accepted fields. Matching checkpoints with a higher sequence replace the prior observation. The [dashboard](../src/dashboard.tsx) uses [server aggregates](../server/metrics.ts). See [metric definitions](METRICS.md) for denominators and interpretation.

## Running environments

- [Local development](../scripts/dev.ts) binds to `127.0.0.1:4173` by default and uses SQLite. The demo seeds invented pieces. Use `npm run dev -- --empty` to start without seeding. Keep local data and credentials outside Git.
- The [Worker](../server/worker.ts) adapts the same API to D1. The [configuration](../wrangler.jsonc) defines static assets, rate limiting, AI and scheduled maintenance. [The schema](../migrations/0001.sql) covers publications and impressions.
- Maintenance runs on local server startup and daily in the configured Worker. It deletes impressions older than 90 days and retries up to five pending analyses when AI is available. A browser reset affects local state. Existing server records age out separately.
