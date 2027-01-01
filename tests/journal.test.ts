import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { importJournal } from '../scripts/journal.ts'
import { openDatabase } from '../server/sqlite.ts'
import { feed, lookup, publish } from '../server/storage.ts'

function journal(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'reader-journal-'))
  const db = openDatabase()
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const write = (name: string, text: string) => writeFileSync(join(dir, name), text)
  return { db, dir, write }
}

test('a local snapshot preserves original words and dates and can be updated by the Mac publisher', async (t) => {
  const { db, dir, write } = journal(t)
  const id = crypto.randomUUID().toUpperCase()
  const text = '  First paragraph.\r\n\r\n   Second — with accents, café.\n'
  write(id + '.txt', text)
  write('.' + id + '.created.json', '1750000000.325')
  write('notes.txt', 'Not a journal entry')
  write(crypto.randomUUID() + '.txt', '  \r\n')
  const copy = crypto.randomUUID()
  write(copy + '.txt', 'Conflict copy')
  write('.' + copy + '.conflict', '')
  symlinkSync(join(dir, 'notes.txt'), join(dir, crypto.randomUUID() + '.txt'))
  assert.deepEqual(await importJournal(db, dir), { added: 1, existing: 0, blank: 1, conflicts: 1 })
  const entry = id.toLowerCase()
  const item = await lookup(db, entry)
  assert(item)
  assert.equal(item.text, text)
  assert.equal(item.revision, 1)
  const catalog = await feed({ db })
  assert.equal(catalog.fragments.length, 1)
  assert.equal(catalog.fragments[0].publishedAt, 1750000000325)
  assert.equal(catalog.fragments[0].text, text)
  assert(!JSON.stringify(catalog).includes(entry))
  const revised = await publish({ db }, entry, 'Selected update', 1)
  assert.equal(revised?.id, item.id)
  write(id + '.txt', 'A new draft')
  assert.deepEqual(await importJournal(db, dir), { added: 0, existing: 1, blank: 1, conflicts: 1 })
  assert.deepEqual(
    { ...(await lookup(db, entry)) },
    { id: item.id, revision: 2, text: 'Selected update' },
  )
  assert.equal((await feed({ db })).fragments[0].publishedAt, 1750000000325)
})

test('an invalid snapshot rolls back the batch and leaves the reader usable', async (t) => {
  const { db, dir, write } = journal(t)
  write('10000000-0000-4000-8000-000000000001.txt', 'Valid')
  const name = '20000000-0000-4000-8000-000000000002.txt'
  write(name, 'x'.repeat(100001))
  await assert.rejects(importJournal(db, dir), /publishing API/)
  assert.deepEqual((await feed({ db })).fragments, [])
  write(name, 'Valid again')
  assert.equal((await importJournal(db, dir)).added, 2)
})
