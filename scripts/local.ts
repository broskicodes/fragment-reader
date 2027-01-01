import { chmodSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/sqlite.ts'

export const support = join(homedir(), 'Library', 'Application Support')
export const localFolder = process.env.READER_DATA ?? join(support, 'fragment-reader', 'local')

export function openLocal() {
  mkdirSync(localFolder, { recursive: true, mode: 0o700 })
  const path = join(localFolder, 'reader.sqlite')
  const db = openDatabase(path)
  chmodSync(path, 0o600)
  return db
}
