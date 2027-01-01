import { randomBytes } from 'node:crypto'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer, preview, type Connect, type Plugin } from 'vite'
import { api } from '../server/api.ts'
import { maintenance } from '../server/storage.ts'
import { localFolder as folder, openLocal } from './local.ts'

const port = Number(process.env.PORT ?? 4173)
const db = openLocal()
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
const settings = {
  db,
  publisher,
  analyst,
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
  // A tab left open on an old local sample should reopen the actual collection.
  if (req.method === 'GET' && /^\/f\/0{15}[1-9a-f]\/?(?:\?|$)/.test(req.url ?? '')) {
    res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }).end()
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
console.info('Local reader · ' + folder)
console.info('Publisher and dashboard keys (local only) in ' + keys)
server.printUrls()
