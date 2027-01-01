# Working on Fragment Reader

Start with the [decision log](docs/DECISIONS.md), [experiment log](docs/EXPERIMENTS.md) and [open questions](docs/OPEN_QUESTIONS.md). Check the actual repository state, deployment, model availability and reporting period before drawing conclusions. An experiment proposal is not a measurement.

## Intent

This is a personal collection, optimized for quiet reading on a phone. Keep each published text intact, preserve scroll history and allow long pieces to reach their last line. The reader has two social actions, Like and Share. There is no archive, public engagement count, reply system or reader login. Keep the date at the upper left, Like and Share at the lower right, and the reading surface free of decorative illustrations. Hosted publication requires an explicit snapshot from the separate macOS writing app.

## Before changing ranking

1. Read [how recommendations work](docs/RECOMMENDATIONS.md) and [metric definitions](docs/METRICS.md). Trace the client through `src/reading.ts` and `src/recommend.ts`. Trace analysis through `server/analysis.ts`.
2. Record the question, current version, baseline, primary measure, guardrails and possible sources of bias. Use the private dashboard or `npm run report -- 30` on the intended environment. Check sample size, version drift and reporting coverage. Keep the earlier opt-in period separate from `reading-v2`, which starts reporting at the first view. Keep tokens, raw events and private reports outside this repository.
3. Add a failing example or a replay that discriminates between alternatives. Change one decision at a time. Bump ALGORITHM_VERSION for scoring or signal changes. Bump ANALYSIS_VERSION for model, feature or prompt changes and plan how to rebuild old analyses. Changing a string alone does not refresh stored features.
4. Run `npm run check` and `npm run e2e`. For deployment changes run `npm run worker:check`. Check direct links, backtracking, mobile overflow, first-view reporting, saved refusals, Global Privacy Control and failed model calls.
5. Update the experiment log with observations, uncertainty, the decision and the next check. Append a decision record and update the changelog and relevant contracts. Preserve negative results. Keep facts about synthetic fixtures separate from real audience outcomes.

## Boundaries

Use synthetic fixtures only in isolated automated tests. Development and preview share a persistent local collection that can contain private writing. Never use that collection in test artifacts. Run `npm run import:local` only when the author requests a local copy. Keep the preview on loopback. Never publish an imported database or include journal text, private library counts, screenshots of personal writing, tokens, browser IDs or reports in Git.

Measurement starts by default with the first view. Honor saved refusals and browser Global Privacy Control silently. Avoid prompts, settings switches and retroactive uploads. Document changes to reporting separately from changes to scoring. Keep the dashboard read-only and the two bearer tokens independent.

Publish code, change production settings, activate paid model calls and publish writing only within the user's authorization for the task at hand. The [deployment guide](docs/DEPLOYMENT.md) describes the split between local tests and live resources.
