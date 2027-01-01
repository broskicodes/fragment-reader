import { readFileSync } from 'node:fs'
import { turso } from '../server/vercel.ts'

// Only production builds can initialize the reader. No demo data, personal
// files, or local preview database are part of this deployment.
if (process.env.VERCEL_ENV === 'production') {
  const keys = [process.env.PUBLISH_TOKEN, process.env.DASHBOARD_TOKEN, process.env.CRON_SECRET]
  if (new Set(keys).size !== 3 || keys.some((k) => !k || !/^[!-~]{32,505}$/.test(k)))
    throw new Error(
      'Set independent PUBLISH_TOKEN, DASHBOARD_TOKEN and CRON_SECRET values in Production.',
    )
  const db = turso(process.env)
  try {
    const schema = readFileSync(new URL('../migrations/0001.sql', import.meta.url), 'utf8')
    await db.executeMultiple(schema)
    await db.execute('SELECT id, revision FROM fragments LIMIT 0')
    await db.execute('SELECT impressionId, sequence FROM impressions LIMIT 0')
  } catch {
    throw new Error('Could not initialize the production reader schema. Check the database settings.')
  } finally {
    db.close()
  }
}
