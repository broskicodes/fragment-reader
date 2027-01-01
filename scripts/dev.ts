import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createServer, preview, type Connect, type Plugin } from 'vite'
import { api } from '../server/api.ts'
import { maintenance, words } from '../server/storage.ts'
import { analyzeLocal } from '../server/analysis.ts'
import { openDatabase } from '../server/sqlite.ts'
import { sample } from './sample.ts'

const port = Number(process.env.PORT ?? 4173)
const demo = !process.argv.includes('--empty')
const folder =
  process.env.READER_DATA ??
  join(homedir(), 'Library', 'Application Support', 'fragment-reader', demo ? 'demo' : 'local')
mkdirSync(folder, { recursive: true, mode: 0o700 })
const keys = join(folder, 'keys.json')
if (!existsSync(keys))
  writeFileSync(
    keys,
    JSON.stringify(
      { publisher: randomBytes(32).toString('hex'), analyst: randomBytes(32).toString('hex') },
      null,
      2,
    ),
    { mode: 0o600, flag: 'wx' },
  )
const { publisher, analyst } = JSON.parse(readFileSync(keys, 'utf8'))
const db = openDatabase(join(folder, 'reader.sqlite'))
if (demo)
  for (const [i, text] of sample.entries()) {
    const date = Date.UTC(2026, 11, 18 - i * 3, 12)
    if (words(text))
      await db.run(
        'INSERT OR IGNORE INTO fragments (id,entry,revision,text,publishedAt,updatedAt,analysis) VALUES (?,?,1,?,?,?,?)',
        (i + 1).toString(16).padStart(16, '0'),
        'sample-' + i,
        text,
        date,
        date,
        JSON.stringify(analyzeLocal(text)),
      )
  }
const settings = {
  db,
  publisher,
  analyst,
  demo,
  experiment: process.env.EXPERIMENT,
  controlPercent: Number(process.env.CONTROL_PERCENT),
}
await maintenance(settings)
const host = '127.0.0.1'
const handler: Connect.NextHandleFunction = async (req, res, next) => {
  if (req.headers.host !== host + ':' + port && req.headers.host !== 'localhost:' + port) {
    res.writeHead(403).end()
    return
  }
  if (!req.url?.startsWith('/api/')) {
    next()
    return
  }
  try {
    const parts: Buffer[] = []
    let size = 0
    for await (const buffer of req) {
      size += buffer.length
      if (size > 650000) {
        res.writeHead(413).end()
        return
      }
      parts.push(buffer)
    }
    const url = 'http://' + req.headers.host + req.url
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: parts.length ? Buffer.concat(parts) : undefined,
    })
    const result = await api(request, settings)
    res.writeHead(result.status, Object.fromEntries(result.headers))
    res.end(Buffer.from(await result.arrayBuffer()))
  } catch {
    res.writeHead(400).end()
  }
}
const plugin: Plugin = {
  name: 'reader-api',
  configureServer(server) {
    server.middlewares.use(handler)
  },
  configurePreviewServer(server) {
    server.middlewares.use(handler)
  },
}
const options = { host, port, strictPort: true }
const config = {
  plugins: [plugin],
  server: {
    ...options,
    fs: { strict: true, deny: ['**/.git/**', '**/.env*', '**/*.sqlite*', '**/keys.json', '**/.var/**'] },
  },
  preview: options,
}
const server = process.argv.includes('--built')
  ? await preview(config)
  : await (await createServer(config)).listen()
console.info(demo ? 'Local preview with original sample writing' : 'Empty local publication database')
console.info('Publisher and dashboard keys (local only) in ' + keys)
server.printUrls()
