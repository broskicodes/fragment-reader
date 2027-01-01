# Fragment Reader

A phone-first collection of published pieces from [Fragments for Mac](https://github.com/broskicodes/fragments). Scroll down to read another piece and back up to revisit the sequence you saw. A direct link opens the selected piece first. The reading view has private likes, link sharing, adjustable type and a dark theme.

## Try it locally

Use Node 24 and npm. No cloud account or model key is needed.

```sh
npm ci
npm run dev
```

Open [the reader](http://127.0.0.1:4173/) and [the private dashboard](http://127.0.0.1:4173/dashboard). The demo has fifteen invented fragments and starts with no activity. The server prints the path to a local keys file. Use its **analyst** value to open the dashboard. In **Inspector**, simulate likes and skips to see how recommendations change. Inspector actions do not enter analytics.

For a blank local collection run `npm run dev -- --empty`. This mode has its own persistent database and keys. In Fragments 0.3.0, choose **File → Publishing Settings…** and enter the site origin and its **publisher** value. Click **Publish** in the bottom bar, review the snapshot and confirm. An edit makes **Update** available and preserves the public link. Local preview links work only on the same Mac. A remote reader needs an HTTPS deployment.

## How the feed learns

The server compares the subject, theme, tone, style and length of published pieces. Local word and style features are always available. The optional Workers AI binding adds semantic embeddings and text-grounded analysis. The browser combines individual favorites with reading evidence, discounts repeated material and explores new connections. Only the next unseen page can change. Once the reader reaches the end, they can choose to read again.

Reading history stays in the browser by default. **Aa → Share reading activity** lets someone opt into centralized measurement. Participating browsers send pseudonymous checkpoints, including recommendation context, reading coverage and actions. No account is required. The dashboard shows aggregate data. The author can run `npm run report -- 30` against the local demo to inspect outcomes.

## Development

| Command | Purpose |
| --- | --- |
| `npm run check` | Type-check, build and run deterministic tests |
| `npx playwright install webkit` | Install the test browser once |
| `npm run e2e` | Exercise the built reader and dashboard in WebKit at three viewport sizes with a temporary SQLite database |
| `npm run worker:check` | Build and dry-run the Worker, then exercise the bundled API in an isolated D1 emulator |
| `npm run preview` | Run the built site against the persistent local database |
| `npm run format` | Format source and tests |

## Project record

- [Architecture and API](docs/ARCHITECTURE.md) · [Local configuration and deployment](docs/DEPLOYMENT.md)
- [Recommendation design and weights](docs/RECOMMENDATIONS.md) · [Analytics definitions](docs/METRICS.md)
- [Original proposal](docs/INITIAL-DESIGN.md) · [Decisions](docs/DECISIONS.md) · [Experiments](docs/EXPERIMENTS.md) · [Open questions](docs/OPEN_QUESTIONS.md)
- [Contributor instructions](AGENTS.md) · [Changelog](CHANGELOG.md)

The initial release has no archive or replies. No live reader study has been run. The production database ID in the configuration is a placeholder.
