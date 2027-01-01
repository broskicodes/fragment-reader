# Operating the reader

## Local

Use Node 24 and `npm ci`. Run `npm run dev` for hot reload or `npm run build && npm run preview` for the production UI backed by local SQLite. Both serve only the loopback interface. The local API uses the same request validation, publication rules, ranker and aggregation as the Worker.

The demo stores its own SQLite database and two generated random keys under `~/Library/Application Support/fragment-reader/demo/`. The `--empty` option selects a separate `local/` directory and skips all fixtures. Both modes retain their own changes between launches. For a disposable test directory, set `READER_DATA` to a dedicated path **outside** the project and keep the modes separate. A second port can be chosen with `PORT`. The local server never calls a model provider.

For the demo open `keys.json` in that directory privately. Use the publisher value only in **File → Publishing Settings…** in Fragments. Use the analyst value only on the dashboard. Never pass either value in the URL. Disconnecting the Mac clears its publisher credential. It leaves the site and existing publications intact.

## Cloudflare

Provisioning a public site is a separate step. Check the account, billing and destination before executing these commands. The checked-in database ID is intentionally a placeholder. The dry run validates a bundle without deploying.

1. Use Node 24, run `npm ci`, then `npm run check` and `npm run worker:check`. Verify the account using `npx wrangler whoami`.
2. Create a dedicated database with `npx wrangler d1 create fragment-reader`. Copy `wrangler.jsonc` to the ignored file `wrangler.local.jsonc`, set the returned database ID there, and choose a unique Worker name. For a local-features-only deployment remove the AI binding from the copy. Model enrichment sends a sample of each published revision to Workers AI and can incur usage charges.
3. Apply `npx wrangler d1 migrations apply fragment-reader --remote -c wrangler.local.jsonc`. Verify the target first. Never seed a live database with the demo script.
4. Deploy with `npx wrangler deploy -c wrangler.local.jsonc`. With missing credentials the private endpoints reject requests. Create two different random, printable secrets of at least 32 characters and store them with a password manager. Use `npx wrangler secret put PUBLISH_TOKEN -c wrangler.local.jsonc` and `npx wrangler secret put DASHBOARD_TOKEN -c wrangler.local.jsonc`. Enter each at its prompt. Do not commit them.
5. Test a staging site with invented text first. Verify that the unauthenticated dashboard API returns 401, old revisions get 409, shared links survive updates and dashboard counts respect consent. Check that D1 records match the expected analysis method. Recheck rate limits, provider retention and the privacy notice before inviting readers.
6. Configure the Mac with the final HTTPS origin and its publisher token. Keep the analyst token separate. Any published page and the complete feed are publicly accessible. This version has no unpublish button. Decide how to handle withdrawal before publishing anything sensitive.

The Worker schedules a daily cleanup of events older than 90 days and a retry of up to five pending analyses. Provider backups and request logs have their own retention. Keep experiments disabled until the [study plan](EXPERIMENTS.md) is ready. Analyzing the entire catalog and producing reports in memory suits small collections. Revisit size, query limits and cold compute time before growing traffic.

## Checking results

The dashboard requests aggregates over 7, 30 or 90 UTC days. For the default demo use `npm run report -- 30`. For a hosted instance provide `READER_URL` and `DASHBOARD_TOKEN` in the process environment through a trusted secret manager, then run the same command. The command rejects remote HTTP and redirects. Use `npm run --silent report -- 30 --json` for machine-readable output. Store exports privately outside this tree. Never add dashboard tokens to client-side Vite variables.

To investigate the analysis mix, query only counts in the target database.

```sql
SELECT json_extract(analysis, '$.version') AS version,
       json_extract(analysis, '$.method') AS method,
       pending, count(*) AS pieces
FROM fragments GROUP BY version, method, pending;
```

If a release regresses, roll back the Worker to the last verified deployment and check that its database schema is compatible. A rollback does not undo publications, reader history, or stored analyses. Preserve data and document the incident before changing the schema or reprocessing text.
