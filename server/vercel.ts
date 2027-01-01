import { createClient, type Client } from '@libsql/client/web'
import { allowed, api } from './api.ts'
import { maintenance, type Database, type Settings, type Value } from './storage.ts'

export function turso(env: NodeJS.ProcessEnv) {
  const url = env.TURSO_DATABASE_URL
  const authToken = env.TURSO_AUTH_TOKEN
  if (!url || !authToken || !/^(libsql|https):\/\//.test(url))
    throw new Error('Missing Turso configuration.')
  // Use HTTPS for stateless Vercel Functions. Avoid long-lived websocket sessions.
  return createClient({ url: url.replace(/^libsql:/, 'https:'), authToken, intMode: 'number' })
}

export function database(client: Client): Database {
  return {
    async all<T>(sql: string, ...args: Value[]) {
      const { rows } = await client.execute({ sql, args })
      return rows.map((row) => ({ ...row }) as T)
    },
    async run(sql, ...args) {
      await client.execute({ sql, args })
    },
  }
}

// Bound bursts within a warm instance. Addresses expire from memory in a minute.
// Use project-level Firewall rules to enforce limits across instances.
let minute = -1
const hits = new Map<string, number>()
function limited(req: Request) {
  const now = Math.floor(Date.now() / 60000)
  if (minute !== now) {
    minute = now
    hits.clear()
  }
  const address = req.headers.get('x-vercel-forwarded-for')
  if (!address) return false
  if (!hits.has(address) && hits.size >= 4096) return true
  const count = (hits.get(address) ?? 0) + 1
  hits.set(address, count)
  return count > 120
}

function unavailable() {
  return Response.json(
    { error: 'Reader storage is unavailable.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
export function handler(env: NodeJS.ProcessEnv, connect = () => database(turso(env))) {
  let db: Database | undefined
  return async function fetch(req: Request): Promise<Response> {
    if (limited(req)) return Response.json({ error: 'Slow down and try again.' }, { status: 429 })
    const { PUBLISH_TOKEN: publisher, DASHBOARD_TOKEN: analyst, CRON_SECRET: cron } = env
    const cleanup = new URL(req.url).pathname === '/api/maintenance'
    if (
      cleanup &&
      (req.method !== 'GET' || cron === publisher || cron === analyst || !(await allowed(req, cron)))
    ) {
      return new Response(null, { status: 401 })
    }
    try {
      db ??= connect()
      const settings: Settings = {
        db,
        publisher,
        analyst,
        experiment: env.EXPERIMENT,
        controlPercent: Number(env.CONTROL_PERCENT),
      }
      if (cleanup) {
        await maintenance(settings)
        return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
      }
      return await api(req, settings)
    } catch {
      return unavailable()
    }
  }
}
export const reader = { fetch: handler(process.env) }
