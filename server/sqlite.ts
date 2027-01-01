import { initial, dateColumn, writingDate } from '../scripts/schema.ts'
import { DatabaseSync } from 'node:sqlite'
import type { Database, Value } from './storage.ts'
export function openDatabase(path = ':memory:') {
  const sqlite = new DatabaseSync(path)
  sqlite.exec(initial)
  if (!sqlite.prepare(dateColumn).get()) sqlite.exec(writingDate)
  return {
    all: async <T>(query: string, ...params: Value[]) => sqlite.prepare(query).all(...params) as T[],
    run: async (query: string, ...params: Value[]) => {
      sqlite.prepare(query).run(...params)
    },
    close: () => sqlite.close(),
  } satisfies Database & { close: () => void }
}
