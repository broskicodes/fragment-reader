import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { Database, Value } from './storage.ts'
export function openDatabase(path = ':memory:') {
  const sqlite = new DatabaseSync(path)
  sqlite.exec(readFileSync(new URL('../migrations/0001.sql', import.meta.url), 'utf8'))
  return {
    all: async <T>(query: string, ...params: Value[]) => sqlite.prepare(query).all(...params) as T[],
    run: async (query: string, ...params: Value[]) => {
      sqlite.prepare(query).run(...params)
    },
    close: () => sqlite.close(),
  } satisfies Database & { close: () => void }
}
