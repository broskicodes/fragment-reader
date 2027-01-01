# Architecture

One React application serves the mobile reader at `/`, shareable pages at `/f/{id}` and the private dashboard at `/dashboard`. The [entry point](../src/main.tsx) loads the appropriate interface. Both use the same [TypeScript contracts](../src/types.ts) and [HTTP API](../server/api.ts). The native Mac publisher lives in the separate Fragments project.

## What crosses the network

| Request | Access | Purpose |
| --- | --- | --- |
| `GET /api/publish/{entryUUID}` | Publisher token | Look up the latest public snapshot by the Mac entry's stable UUID. A 404 means unpublished. |
| `PUT /api/publish/{entryUUID}` | Publisher token | Submit text, expected revision and the optional ISO calendar day `writtenOn` (YYYY-MM-DD). Zero creates a publication. Updates require the current revision. |
| `GET /api/feed` | Public | Return the published collection, pairwise scores, catalog version and experiment settings. |
| `POST /api/impressions` | Public write, subject to browser reporting policy | Send one cumulative checkpoint of a visible impression. |
| `GET /api/admin/metrics?days=30` | Dashboard token | Return grouped report data for 7, 30 or 90 UTC calendar days. |

Publisher and dashboard credentials are separate bearer tokens. The credentials belong outside the repository. The dashboard interface can load without a token. The report cannot.

## Local preview

Development and built preview share a persistent SQLite database on this Mac. Starting either server leaves the collection as it is. The explicit [local import](../scripts/journal.ts) behind `npm run import:local` copies missing nonempty entries, skips conflict copies and preserves original dates. Existing copies are left alone. The import runs locally, makes no network calls and starts no watcher. Subsequent individual changes require an explicit update. The same feed endpoint serves every local copy to clients with access to the loopback server. Never forward this port or reuse the local database for deployment.

## Publication lifecycle

1. The Mac sends the selected snapshot on an explicit publish or update. The public page gets an independent ID. Revisions retain the public link, original publication time and first known writing date. The Mac sends the creation day displayed locally. The reader displays that date in every time zone and falls back to the publication time for older clients. Feed recency still uses `publishedAt`. The database checks the expected revision within the write. On a 409, fetch the latest snapshot before asking the author to reconcile the change.
2. [Storage](../server/storage.ts) records the latest text and local analysis together. If the AI binding is configured, [analysis](../server/analysis.ts) sends a sample of the published text for structured extraction and embeddings. A delayed job can apply its results only to the corresponding pending revision. Incomplete enrichment remains retryable.
3. A feed request hashes the public records and analyses to detect changes. The server builds or reuses an in-memory similarity index for that catalog. The public response omits the Mac UUID, model output and underlying vectors. All published texts are available to anyone who requests the feed.

## Reading and measurement

The [reading session](../src/reading.ts) keeps per-browser preferences, a pseudonymous ID, likes and reading signals locally. [Ranking](../src/recommend.ts) chooses the next unseen piece from the catalog. The session preserves the sequence already shown. A fresh shared link opens its target. The [recommendation notes](RECOMMENDATIONS.md) explain the scoring and current limitations.

The browser history entry holds the ordered public IDs, current index, **Read again** mode and scroll fractions by revision. Tab storage keeps a backup for reloads when browser history state is missing. New links take precedence over any saved position. Restore the latest text for each surviving ID and start an edited piece at the top. A confirmed reset clears both copies. The sequence and scroll offsets stay local.

The initial completion rule requires at least 90% text coverage and 65% of estimated reading time. That estimate has a 2.4-second floor and starts at 225 words per minute. After five eligible reading samples, the estimate gives 60% weight to the reader's median pace. A transition under 1.3 active seconds counts as a skip only for a piece of at least 12 words without a like, share or completion. These thresholds are hypotheses. Record any change alongside the algorithm and measurement versions.

By default the client sends pseudonymous checkpoints from the first view to the server serving the reader. A saved refusal or active browser Global Privacy Control signal suppresses reporting silently. There is no prompt or in-app switch. Each checkpoint describes the current view, including the recommendation reason, any earlier piece used as an anchor and interaction measurements. Past sessions are never backfilled. Server validation limits the accepted fields. Matching checkpoints with a higher sequence replace the prior observation. The [dashboard](../src/dashboard.tsx) uses [server aggregates](../server/metrics.ts). See [metric definitions](METRICS.md) for denominators and interpretation.

## Running environments

- [Local development](../scripts/dev.ts) binds to `127.0.0.1:4173` by default and uses SQLite. Both `npm run dev` and `npm run preview` use the local data directory described in [deployment](DEPLOYMENT.md). Keep data and credentials outside Git.
- [Vercel Functions](../api) forward Web Requests to the shared API through a [libSQL adapter](../server/vercel.ts). Production uses Turso over HTTPS. Server-side feature extraction and browser ranking work without a paid model. The [Vercel configuration](../vercel.json) maps shared links and the dashboard to Vite, sets headers and schedules maintenance.
- The [Worker](../server/worker.ts) adapts the same API to D1. The [configuration](../wrangler.jsonc) defines static assets, rate limiting, AI and scheduled maintenance. [The schema](../migrations/0001.sql) covers publications and impressions.
- Maintenance runs on local server startup and daily on Vercel or the configured Worker. It deletes impressions older than 90 days and retries up to five pending analyses when AI is available. A browser reset affects local state. Existing server records age out separately.
