import { join } from 'node:path'
import { importJournal } from './journal.ts'
import { openLocal, support } from './local.ts'

const db = openLocal()
try {
  const counts = await importJournal(db, join(support, 'fragments', 'Entries'))
  console.info('Local Fragments snapshot', counts)
} finally {
  db.close()
}
