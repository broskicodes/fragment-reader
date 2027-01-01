import type { Fragment, Feed } from '../src/types.ts'
import {
  analyze,
  analyzeLocal,
  ANALYSIS_VERSION,
  buildIndex,
  type AiBinding,
  type Analysis,
} from './analysis.ts'

export type Value = string | number | null
export interface Database {
  all<T>(query: string, ...params: Value[]): Promise<T[]>
  run(query: string, ...params: Value[]): Promise<void>
}
export interface Settings {
  db: Database
  publisher?: string
  analyst?: string
  ai?: AiBinding
  controlPercent?: number
  experiment?: string
  defer?: (task: Promise<unknown>) => void
}
type Row = Omit<Fragment, 'words'> & { analysis: string }
type Publication = Pick<Fragment, 'id' | 'text' | 'revision'>
const fields = 'id, text, revision, writtenOn, publishedAt, updatedAt'
const encoder = new TextEncoder()
export const words = (s: string) => s.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0
export async function fragments(db: Database): Promise<Fragment[]> {
  const rows = await db.all<Omit<Fragment, 'words'>>(
    'SELECT ' + fields + ' FROM fragments ORDER BY publishedAt DESC, id',
  )
  return rows.map((row) => ({ ...row, words: words(row.text) }))
}

// Cache one derived graph per isolate. Detect publication, re-analysis and retraction
// by hashing the actual rows; never rely on an update signal reaching every isolate.
let cached: Pick<Feed, 'catalog' | 'index' | 'fragments'> | undefined
export async function feed(s: Settings): Promise<Feed> {
  const rows = await s.db.all<Row>(
    'SELECT ' + fields + ', analysis FROM fragments ORDER BY publishedAt DESC, id',
  )
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(rows)))
  const catalog =
    ANALYSIS_VERSION +
    '-' +
    Array.from(new Uint8Array(digest).slice(0, 8), (n) => n.toString(16).padStart(2, '0')).join('')
  if (cached?.catalog !== catalog) {
    const items = rows.map(({ id, analysis }) => ({ id, analysis: JSON.parse(analysis) as Analysis }))
    cached = {
      catalog,
      index: buildIndex(items),
      fragments: rows.map(({ analysis, ...row }) => ({ ...row, words: words(row.text) })),
    }
  }
  const controlPercent = Math.max(0, Math.min(100, Math.floor(Number(s.controlPercent) || 0)))
  return { ...cached, experiment: s.experiment || 'reading-v2', controlPercent }
}

export async function lookup(db: Database, entry: string) {
  return (await db.all<Publication>('SELECT id,revision,text FROM fragments WHERE entry=?', entry))[0]
}

// Compare-and-swap in the write statement protects against a concurrent update
// even when another Mac and this Mac checked the same revision moments apart.
export async function publish(
  s: Settings,
  entry: string,
  text: string,
  revision: number,
  writtenOn: string | null = null,
) {
  const now = Date.now()
  const local = JSON.stringify(analyzeLocal(text))
  const pending = s.ai ? 1 : 0
  const [updated] =
    revision === 0
      ? await s.db.all<Publication>(
          'INSERT INTO fragments (id,entry,revision,text,publishedAt,updatedAt,analysis,pending,writtenOn) VALUES (?,?,1,?,?,?,?,?,?) ON CONFLICT(entry) DO NOTHING RETURNING id,revision,text',
          crypto.randomUUID().replaceAll('-', '').slice(0, 16),
          entry,
          text,
          now,
          now,
          local,
          pending,
          writtenOn,
        )
      : await s.db.all<Publication>(
          'UPDATE fragments SET text=?, revision=revision+1, updatedAt=?,analysis=?, pending=?, writtenOn=COALESCE(writtenOn,?) WHERE entry=? AND revision=? RETURNING id,revision,text',
          text,
          now,
          local,
          pending,
          writtenOn,
          entry,
          revision,
        )
  if (updated && s.ai) {
    const task = enrich(s.db, s.ai, updated)
    if (s.defer) s.defer(task)
    else await task
  }
  return updated
}

async function enrich(db: Database, ai: AiBinding, row: Publication) {
  const result = await analyze(row.text, ai)
  if (result.method === 'local') return
  await db.run(
    'UPDATE fragments SET analysis=?, pending=? WHERE id=? AND revision=? AND pending=1',
    JSON.stringify(result),
    result.method === 'enriched' ? 0 : 1,
    row.id,
    row.revision,
  )
}

export async function maintenance(s: Settings) {
  await s.db.run('DELETE FROM impressions WHERE started < ?', Date.now() - 90 * 86400000)
  if (s.ai) {
    const queue = await s.db.all<Publication>(
      'SELECT id,revision,text FROM fragments WHERE pending=1 ORDER BY random() LIMIT 5',
    )
    for (const row of queue) await enrich(s.db, s.ai, row)
  }
}
