import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { publish, type Database } from '../server/storage.ts'

const entryName = /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.txt$/i

function creationTime(path: string, fallback: number) {
  if (!existsSync(path)) return Math.round(fallback)
  const seconds: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (typeof seconds !== 'number' || !Number.isFinite(new Date(seconds * 1000).valueOf()))
    throw Error('Invalid journal creation date.')
  return Math.round(seconds * 1000)
}

// An explicit, insert-only snapshot. Use the publisher's identity mapping and
// local analysis without configuring any model binding or sending a request.
export async function importJournal(db: Database, folder: string) {
  const counts = { added: 0, existing: 0, blank: 0, conflicts: 0 }
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const files = readdirSync(folder, { withFileTypes: true })
  await db.run('BEGIN IMMEDIATE')
  try {
    for (const file of files) {
      const id = entryName.exec(file.name)?.[1]
      if (!id || !file.isFile()) continue
      if (existsSync(join(folder, '.' + id + '.conflict'))) {
        counts.conflicts++
        continue
      }
      const entry = id.toLowerCase()
      if ((await db.all('SELECT 1 FROM fragments WHERE entry=?', entry)).length) {
        counts.existing++
        continue
      }
      const path = join(folder, file.name)
      const bytes = readFileSync(path)
      const text = decoder.decode(bytes)
      if (!text.trim()) {
        counts.blank++
        continue
      }
      if (bytes.length > 100000 || text.includes('\u0000'))
        throw Error('A journal entry cannot be represented by the publishing API.')
      const { birthtimeMs, mtimeMs } = statSync(path)
      const created = creationTime(join(folder, '.' + id + '.created.json'), birthtimeMs)
      const writtenOn = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(created)
      const result = await publish({ db }, entry, text, 0, writtenOn)
      if (!result) throw Error('Unable to insert new journal entry.')
      await db.run(
        'UPDATE fragments SET publishedAt=?, updatedAt=? WHERE id=?',
        created,
        Math.max(created, Math.round(mtimeMs)),
        result.id,
      )
      counts.added++
    }
    await db.run('COMMIT')
    return counts
  } catch (error) {
    await db.run('ROLLBACK')
    throw error
  }
}
