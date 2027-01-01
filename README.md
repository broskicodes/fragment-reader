# Fragment Reader

A phone-first collection of published pieces from [Fragments for Mac](https://github.com/broskicodes/fragments). Scroll down to read another piece and back up to revisit the sequence you saw. A long piece scrolls within the center of the page. Swipe up or tap **Keep reading** until the last lines are visible. At the last line, pause and make a fresh swipe or trackpad gesture to advance. Small movements leave the page in place. **Next fragment** turns the page directly. Refresh keeps your sequence in this tab, including your position in unchanged pieces. **Aa → Reset reading history → Clear likes and history** starts over and clears likes on this browser. A direct link opens the selected piece first. Each page puts the date at the upper left and Like and Share at the lower right. Use **Aa** to adjust type. Light and dark themes are available. Likes have no public count.

## Try it locally

Use Node 24 and npm. No cloud account or model key is needed.

```sh
npm ci
npm run dev
```

Open [the reader](http://127.0.0.1:4173/). Development and built preview share a persistent local collection. A new collection starts empty.

To preview saved Fragments entries on this Mac, run `npm run import:local` once with no arguments, then refresh the reader. This explicitly copies missing, nonempty entries with their original dates into local SQLite. The import skips conflict copies, makes no network requests, leaves existing copies unchanged and sets up no automatic sync. Anyone with access to the local site can read the entire imported collection. Keep it on loopback and keep this database out of Git and hosted deployments.

The server prints the path to a local keys file. Use its **analyst** value to open [the private dashboard](http://127.0.0.1:4173/dashboard). In **Inspector**, simulate likes and skips to see how recommendations change. Inspector actions do not enter analytics.

## Publish or update an individual entry

With the local reader running at its default address, Fragments 0.3.1 connects automatically on this Mac. Click **Publish** or **Update**, then click **Confirm** in the same spot within five seconds. The first click arms the button. Editing, switching entries or waiting cancels the confirmation. **Published** means the saved reader copy matches the active text. An update keeps its link.

The default destination is this Mac only. For a hosted site, the optional **File → Publishing Settings…** menu configures a separate HTTPS origin and publisher credential. Local credentials stay on this Mac.

## How the feed learns

The server compares the subject, theme, tone, style and length of published pieces. Local word and style features are always available. The optional Workers AI binding adds semantic embeddings and text-grounded analysis. The browser combines individual favorites with reading evidence, discounts repeated material and explores new connections. Only the next unseen page can change. Once the reader reaches the end, they can choose to read again.

Personalization runs in the browser. The reader sends pseudonymous activity to its own server from the first view by default. Reports include recommendation context, active reading time, coverage and actions. A saved refusal from an earlier version or an active browser Global Privacy Control signal suppresses reporting. There is no prompt, switch or upload of past sessions. Local preview reports stay on the Mac.

The dashboard shows aggregates. Run `npm run report -- 30` against the local server to inspect performance. Keep [measurement versions](docs/METRICS.md) separate when comparing periods.

## Development

| Command | Purpose |
| --- | --- |
| `npm run check` | Type-check, build and run deterministic tests |
| `npx playwright install webkit chromium` | Install the test browsers once |
| `npm run e2e` | Exercise the reader and dashboard in WebKit at five sizes and check touch swipes in Chromium against a temporary database |
| `npm run build:vercel` | Build the UI and initialize the configured database only on Vercel Production |
| `npm run worker:check` | Build and dry-run the Worker, then exercise the bundled API in an isolated D1 emulator |
| `npm run import:local` | Explicitly copy missing saved entries to this Mac's local preview |
| `npm run preview` | Run the built site against the same local database as development |
| `npm run format` | Format source and tests |

## Project record

- [Architecture and API](docs/ARCHITECTURE.md) · [Local configuration and deployment](docs/DEPLOYMENT.md)
- [Recommendation design and weights](docs/RECOMMENDATIONS.md) · [Analytics definitions](docs/METRICS.md)
- [Original proposal](docs/INITIAL-DESIGN.md) · [Decisions](docs/DECISIONS.md) · [Experiments](docs/EXPERIMENTS.md) · [Open questions](docs/OPEN_QUESTIONS.md)
- [Contributor instructions](AGENTS.md) · [Changelog](CHANGELOG.md)

The initial release has no archive or replies. No live reader study has been run. The [Vercel deployment](docs/DEPLOYMENT.md#vercel) uses a separate Turso database. The optional Cloudflare configuration has a placeholder D1 ID.
