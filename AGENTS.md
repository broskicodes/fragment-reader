# Working on Fragment Reader

Start with the [decision log](docs/DECISIONS.md), [experiment log](docs/EXPERIMENTS.md) and [open questions](docs/OPEN_QUESTIONS.md). Check the actual repository state, deployment, model availability and reporting period before drawing conclusions. An experiment proposal is not a measurement.

## Intent

This is a personal collection, optimized for quiet reading on a phone. Keep each published text intact, preserve scroll history and allow long pieces to reach their last line. The reader has two social actions, Like and Share. There is no archive, public engagement count, reply system or reader login. Publication requires an explicit snapshot from the separate macOS writing app.

## Before changing ranking

1. Read [how recommendations work](docs/RECOMMENDATIONS.md) and [metric definitions](docs/METRICS.md). Trace the client through `src/reading.ts` and `src/recommend.ts`. Trace analysis through `server/analysis.ts`.
2. Record the question, current version, baseline, primary measure, guardrails and possible sources of bias. Use the private dashboard or `npm run report -- 30` on the intended environment. Check sample size, version drift and consent coverage. Keep tokens, raw events and private reports outside this repository.
3. Add a failing example or a replay that discriminates between alternatives. Change one decision at a time. Bump ALGORITHM_VERSION for scoring or signal changes. Bump ANALYSIS_VERSION for model, feature or prompt changes and plan how to rebuild old analyses. Changing a string alone does not refresh stored features.
4. Run `npm run check` and `npm run e2e`. For deployment changes run `npm run worker:check`. Check direct links, backtracking, mobile overflow, reading without consent and failed model calls.
5. Update the experiment log with observations, uncertainty, the decision and the next check. Append a decision record and update the changelog and relevant contracts. Preserve negative results. Keep facts about synthetic fixtures separate from real audience outcomes.

## Boundaries

Use invented prose in automated tests and previews. Keep the demo database and keys outside the working tree. No reader events before opt-in. Never commit API credentials, browser IDs or analytics exports. The dashboard must remain read-only and the two bearer tokens must stay independent. Keep personal drafts, iCloud files and local journal metadata off the website.

Publish code, change production settings, activate paid model calls and publish writing only within the user's authorization for the task at hand. The [deployment guide](docs/DEPLOYMENT.md) describes the split between local tests and live resources.
