# Operating the reader

## Local

Use Node 24 and `npm ci`. Run `npm run dev` for hot reload or `npm run build && npm run preview` for the production UI backed by local SQLite. Both serve only the loopback interface. The local API uses the same request validation, publication rules, ranker and aggregation as the Worker.

Both modes default to `http://127.0.0.1:4173` and share `~/Library/Application Support/fragment-reader/local/`. This directory contains persistent SQLite data and separate generated publisher and analyst keys. No starter writing is inserted. Local analysis uses no model provider. To isolate an automated test, use a dedicated `READER_DATA` path outside the project and a different `PORT`. Keep test fixtures confined to tests.

Run `npm run import:local` without arguments only when the author wants a local preview of saved writing. It skips blank entries and conflict copies, inserts missing Fragments entries with their original creation dates and leaves existing copies untouched. If an entry fails validation, the import rolls back the batch. The import makes no network requests and never synchronizes later changes. Refresh the reader to see the updated collection. Keep the server bound to loopback. Never tunnel the local feed, copy this database to a hosted instance or include private text in test output.

Fragments 0.3.1 reads the local publisher credential from `local/keys.json` automatically and uses it only with `http://127.0.0.1:4173`. No form is required for local use. The analyst credential is for the private dashboard. Never put either credential in a URL. A hosted site has separate credentials and requires explicit configuration.

## Vercel

Use the author's own Vercel account with [GitHub integration](https://vercel.com/docs/git/vercel-for-github) limited to `broskicodes/fragment-reader`. Select the repository root, Vite and Node 24. Use `main` for production. The [project configuration](../vercel.json) supplies the build command, deep links, headers and daily maintenance. An ordinary GitHub push only deploys after the project has been linked.

1. Provision an empty [Turso database](https://vercel.com/marketplace/tursocloud/database) and connect it to **Production** only. Supply `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. The [adapter](../server/vercel.ts) uses libSQL over HTTPS. Keep authoring files, local SQLite data, reports and local credentials off the host.
2. Set independent random `PUBLISH_TOKEN`, `DASHBOARD_TOKEN` and `CRON_SECRET` values on Production. Each must be 32 to 505 printable ASCII characters with no spaces. Never add a client prefix. Store the publishing credential in the app's Keychain and the dashboard credential separately. Keep previews isolated. With no database configured, a function returns 503.
3. Run `npm run check` and `npm run e2e`. The production build applies the [initial schema](../migrations/0001.sql) and adds [writtenOn](../migrations/0002.sql) only when missing. For legacy entries, match existing published IDs to Mac creation metadata and fill only missing dates. Preserve text, revisions, links and publication timestamps. It inserts no rows. Apply future changes as explicit migrations and maintain rollback compatibility. Redeploy when credentials change.
4. Before connecting the writer, verify a fresh HTTPS feed has zero fragments, private endpoints return 401 without credentials and a new UUID returns 404 with publisher authorization. Check that a valid dashboard key returns the aggregate report and shared routes return the HTML shell. Never send local writing to test a deployment.
5. Configure the writer with the canonical production HTTPS origin. Only explicitly confirmed snapshots belong on the public site. A local receipt does not prove a public copy exists. Publishing twice must update the same public link. Use a disposable test database to test writes.

[Daily cleanup](https://vercel.com/docs/cron-jobs/manage-cron-jobs) calls `/api/maintenance` with the cron credential and deletes impression rows older than 90 days. Check job logs and provider retention independently. A warm function instance limits bursts to 120 requests per minute per forwarded address. Use Vercel Firewall rules for distributed traffic. The local analysis engine runs on Vercel. Optional Workers AI requires the separate configuration below. Roll back code from the project's Deployments view and check schema compatibility. A code rollback leaves the database intact.

## Cloudflare

Provisioning a public site is a separate step. Check the account, billing and destination before executing these commands. The checked-in database ID is intentionally a placeholder. The dry run validates a bundle without deploying.

1. Use Node 24, run `npm ci`, then `npm run check` and `npm run worker:check`. Verify the account using `npx wrangler whoami`.
2. Create a dedicated database with `npx wrangler d1 create fragment-reader`. Copy `wrangler.jsonc` to the ignored file `wrangler.local.jsonc`, set the returned database ID there, and choose a unique Worker name. For a local-features-only deployment remove the AI binding from the copy. Model enrichment sends a sample of each published revision to Workers AI and can incur usage charges.
3. Apply `npx wrangler d1 migrations apply fragment-reader --remote -c wrangler.local.jsonc`. Verify the target first. Keep hosted publication separate from the Mac's local import.
4. Deploy with `npx wrangler deploy -c wrangler.local.jsonc`. With missing credentials the private endpoints reject requests. Create two different random, printable secrets of at least 32 characters and store them with a password manager. Use `npx wrangler secret put PUBLISH_TOKEN -c wrangler.local.jsonc` and `npx wrangler secret put DASHBOARD_TOKEN -c wrangler.local.jsonc`. Enter each at its prompt. Do not commit them.
5. Test a staging site with material cleared for publication. Verify that the unauthenticated dashboard API returns 401, stale updates get 409 and shared links survive edits. Check first-view reporting and silent suppression for saved refusals and Global Privacy Control. Verify that D1 records match the expected analysis method. Review rate limits, provider retention, reporting disclosures and privacy requirements before inviting readers.
6. Configure the Mac with the final HTTPS origin and its publisher token. Keep the analyst token separate. Any published page and the complete feed are publicly accessible. This version has no unpublish button. Decide how to handle withdrawal before publishing anything sensitive.

The Worker schedules a daily cleanup of events older than 90 days and a retry of up to five pending analyses. Provider backups and request logs have their own retention. Keep experiments disabled until the [study plan](EXPERIMENTS.md) is ready. Analyzing the entire catalog and producing reports in memory suits small collections. Revisit size, query limits and cold compute time before growing traffic.

## Checking results

The dashboard requests aggregates over 7, 30 or 90 UTC days. For the local server at the default address use `npm run report -- 30`. For a hosted instance provide `READER_URL` and `DASHBOARD_TOKEN` in the process environment through a trusted secret manager, then run the same command. The command rejects remote HTTP and redirects. Use `npm run --silent report -- 30 --json` for machine-readable output. Store exports privately outside this tree. Never add dashboard tokens to client-side Vite variables.

To investigate the analysis mix, query only counts in the target database.

```sql
SELECT json_extract(analysis, '$.version') AS version,
       json_extract(analysis, '$.method') AS method,
       pending, count(*) AS pieces
FROM fragments GROUP BY version, method, pending;
```

If a release regresses, roll back the Worker to the last verified deployment and check that its database schema is compatible. A rollback does not undo publications, reader history, or stored analyses. Preserve data and document the incident before changing the schema or reprocessing text.
