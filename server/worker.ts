import { api } from './api.ts'
import { maintenance, type Settings, type Value } from './storage.ts'
import type { AiBinding } from './analysis.ts'

interface Env {
  DB: {
    prepare(query: string): {
      bind(...args: Value[]): { all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown> }
    }
  }
  PUBLISH_TOKEN?: string
  DASHBOARD_TOKEN?: string
  AI?: AiBinding
  CONTROL_PERCENT?: string
  EXPERIMENT?: string
  LIMITER?: { limit(input: { key: string }): Promise<{ success: boolean }> }
}
type Context = { waitUntil(promise: Promise<unknown>): void }
function settings(env: Env, ctx: Context): Settings {
  return {
    db: {
      all: async <T>(q: string, ...params: Value[]) =>
        (
          await env.DB.prepare(q)
            .bind(...params)
            .all<T>()
        ).results,
      run: async (q, ...params) => {
        await env.DB.prepare(q)
          .bind(...params)
          .run()
      },
    },
    publisher: env.PUBLISH_TOKEN,
    analyst: env.DASHBOARD_TOKEN,
    ai: env.AI,
    controlPercent: Number(env.CONTROL_PERCENT),
    experiment: env.EXPERIMENT,
    defer: (task) => ctx.waitUntil(task),
  }
}
export default {
  async fetch(req: Request, env: Env, ctx: Context) {
    if (
      env.LIMITER &&
      !(await env.LIMITER.limit({ key: req.headers.get('CF-Connecting-IP') || 'unknown' })).success
    )
      return Response.json({ error: 'Slow down and try again.' }, { status: 429 })
    return api(req, settings(env, ctx))
  },
  scheduled(_: unknown, env: Env, ctx: Context) {
    ctx.waitUntil(maintenance(settings(env, ctx)))
  },
}
