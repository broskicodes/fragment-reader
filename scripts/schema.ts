import { readFileSync } from 'node:fs'
import type { Client } from '@libsql/client/web'

export const initial = readFileSync(new URL('../migrations/0001.sql', import.meta.url), 'utf8')
export const writingDate = readFileSync(new URL('../migrations/0002.sql', import.meta.url), 'utf8')
export const dateColumn = "SELECT 1 FROM pragma_table_info('fragments') WHERE name = 'writtenOn'"

export async function migrate(db: Client) {
  await db.executeMultiple(initial)
  if (!(await db.execute(dateColumn)).rows.length) {
    try {
      await db.execute(writingDate)
    } catch (error) {
      // Another deployment can add the column between the check and the ALTER.
      if (!(await db.execute(dateColumn)).rows.length) throw error
    }
  }
  await db.execute('SELECT id, revision, writtenOn FROM fragments LIMIT 0')
  await db.execute('SELECT impressionId, sequence FROM impressions LIMIT 0')
}
