// Keep tokens out of arguments, history, and output. Request aggregate data only.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Metrics } from '../server/metrics.ts'

const site = new URL(process.env.READER_URL ?? 'http://127.0.0.1:4173')
const days = Number(process.argv[2] ?? 30)
const local = ['127.0.0.1', 'localhost'].includes(site.hostname)
if (!local && site.protocol !== 'https:') throw Error('Use HTTPS for a hosted report.')
if (![7, 30, 90].includes(days)) throw Error('Choose 7, 30, or 90 UTC days.')
let key = process.env.DASHBOARD_TOKEN
if (local && !key && site.origin === 'http://127.0.0.1:4173') {
  const folder =
    process.env.READER_DATA ??
    join(homedir(), 'Library', 'Application Support', 'fragment-reader', 'demo')
  key = JSON.parse(readFileSync(join(folder, 'keys.json'), 'utf8')).analyst
}
if (!key) throw Error('Set DASHBOARD_TOKEN for this reader.')
const response = await fetch(new URL('/api/admin/metrics?days=' + days, site), {
  redirect: 'error',
  headers: { Authorization: 'Bearer ' + key },
})
if (!response.ok) throw Error('Could not read aggregate data. HTTP ' + response.status)
const report = (await response.json()) as Metrics
if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
else {
  console.info(
    site.origin + ' · ' + days + ' UTC days through ' + new Date(report.generatedAt).toISOString(),
  )
  console.table(
    report.cohorts.map((c) => ({
      experiment: c.experiment,
      algorithm: c.algorithm,
      variant: c.variant,
      catalogs: c.catalogs,
      readers: c.readers,
      readersWhoLiked: c.readersWhoLiked,
      sessions: c.sessions,
      impressions: c.impressions,
      completed: c.completions,
      skips: c.skips,
      shares: c.shares,
      rereads: c.rereads,
    })),
  )
  if (!report.total.impressions) console.info('No opted-in impressions in this period.')
  console.info(
    'Counts cover participating browser IDs. Changes in content and audience can affect comparisons.',
  )
}
