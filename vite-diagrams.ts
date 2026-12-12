import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, watch, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createServer as createMcpServer } from './mcp/tools'

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'localhost'])

/**
 * MCP over HTTP at /mcp, the same tools as `npm run mcp` on stdio. Stateless: a fresh server per request,
 * JSON replies, no sessions. Loopback only: the dev server also listens on the network, and these tools
 * write and delete diagrams. A browser page from another site is refused by its Origin.
 */
async function mcp(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin
  let originHost = ''
  try {
    originHost = origin ? new URL(origin).hostname.replace(/^\[|\]$/g, '') : ''
  } catch {
    originHost = '?'
  }
  if (!LOOPBACK.has(req.socket.remoteAddress ?? '') || (origin && !LOOPBACK.has(originHost))) {
    res.statusCode = 403
    return res.end('Forbidden')
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' })
    return res.end('Method not allowed')
  }
  const server = createMcpServer()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  try {
    await server.connect(transport)
    await transport.handleRequest(req, res)
  } catch (e) {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: e instanceof Error ? e.message : 'Internal error' } }))
    }
  }
}

const EXT = '.dwell.json'
const NAME = /^[a-z0-9][a-z0-9._-]*$/

/**
 * Serves the diagrams folder to the app so a file edited by the MCP server (or by hand) appears live,
 * and what you change in the app is written back. Dev and preview only, nothing here ships in the build.
 */
export function diagramFiles(): Plugin {
  const dir = resolve(process.env.DWELL_DIR ?? join(process.cwd(), 'diagrams'))
  const clients = new Set<ServerResponse>()
  let watching = false

  const startWatch = () => {
    if (watching) return
    watching = true
    mkdirSync(dir, { recursive: true })
    let timer: NodeJS.Timeout | undefined
    let catTimer: NodeJS.Timeout | undefined
    watch(dir, (_event, file) => {
      if (file === 'catalogue.json' || file === 'timings.json') {
        clearTimeout(catTimer)
        catTimer = setTimeout(() => {
          for (const c of clients) c.write(`data: ${JSON.stringify({ catalogue: true })}\n\n`)
        }, 80)
        return
      }
      if (!file || !file.endsWith(EXT)) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        const name = file.slice(0, -EXT.length)
        for (const c of clients) c.write(`data: ${JSON.stringify({ name })}\n\n`)
      }, 80)
    })
  }

  const body = (req: IncomingMessage) =>
    new Promise<string>((ok, bad) => {
      let s = ''
      req.on('data', (d) => {
        s += d
        if (s.length > 8_000_000) bad(new Error('Too large'))
      })
      req.on('end', () => ok(s))
      req.on('error', bad)
    })

  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const path = url.pathname.replace(/^\/+|\/+$/g, '')
    if (path === 'timings') {
      // Times set for built-in steps, kept apart from catalogue.json so older copies of the app cannot overwrite them.
      const f = join(dir, 'timings.json')
      if (req.method === 'GET') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(existsSync(f) ? readFileSync(f) : '{}')
      }
      if (req.method === 'PUT') {
        try {
          const text = await body(req)
          const v = JSON.parse(text)
          if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object')
          mkdirSync(dir, { recursive: true })
          writeFileSync(f + '.tmp', text)
          renameSync(f + '.tmp', f)
          res.statusCode = 204
          return res.end()
        } catch {
          res.statusCode = 400
          return res.end('Bad timings')
        }
      }
    }
    if (path === 'catalogue') {
      const f = join(dir, 'catalogue.json')
      if (req.method === 'GET') {
        res.setHeader('Content-Type', 'application/json')
        return res.end(existsSync(f) ? readFileSync(f) : '[]')
      }
      if (req.method === 'PUT') {
        try {
          const text = await body(req)
          if (!Array.isArray(JSON.parse(text))) throw new Error('not a list')
          mkdirSync(dir, { recursive: true })
          writeFileSync(f + '.tmp', text)
          renameSync(f + '.tmp', f)
          res.statusCode = 204
          return res.end()
        } catch {
          res.statusCode = 400
          return res.end('Bad catalogue')
        }
      }
    }
    if (req.method === 'GET' && path === 'events') {
      startWatch()
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
      res.write(': connected\n\n')
      clients.add(res)
      req.on('close', () => clients.delete(res))
      return
    }
    if (req.method === 'GET' && path === '') {
      const rows = existsSync(dir)
        ? readdirSync(dir)
            .filter((f) => f.endsWith(EXT))
            .map((f) => ({ name: f.slice(0, -EXT.length), updated: statSync(join(dir, f)).mtimeMs }))
            .sort((a, b) => b.updated - a.updated)
        : []
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(rows))
      return
    }
    if (!NAME.test(path)) return next()
    const file = join(dir, path + EXT)
    if (req.method === 'GET') {
      if (!existsSync(file)) {
        res.statusCode = 404
        return res.end('Not found')
      }
      res.setHeader('Content-Type', 'application/json')
      return res.end(readFileSync(file))
    }
    if (req.method === 'PUT') {
      try {
        const text = await body(req)
        JSON.parse(text)
        mkdirSync(dir, { recursive: true })
        const tmp = file + '.tmp'
        writeFileSync(tmp, text)
        renameSync(tmp, file)
        res.statusCode = 204
        return res.end()
      } catch {
        res.statusCode = 400
        return res.end('Bad diagram')
      }
    }
    next()
  }

  return {
    name: 'dwell-diagrams',
    configureServer(s) {
      s.middlewares.use('/mcp', (req, res) => void mcp(req, res))
      s.middlewares.use('/api/timings', (req, res, next) => {
        req.url = '/timings'
        void handle(req, res, next)
      })
      s.middlewares.use('/api/diagrams', (req, res, next) => void handle(req, res, next))
      s.middlewares.use('/api/catalogue', (req, res, next) => {
        req.url = '/catalogue'
        void handle(req, res, next)
      })
    },
    configurePreviewServer(s) {
      s.middlewares.use('/mcp', (req, res) => void mcp(req, res))
      s.middlewares.use('/api/timings', (req, res, next) => {
        req.url = '/timings'
        void handle(req, res, next)
      })
      s.middlewares.use('/api/diagrams', (req, res, next) => void handle(req, res, next))
      s.middlewares.use('/api/catalogue', (req, res, next) => {
        req.url = '/catalogue'
        void handle(req, res, next)
      })
    },
  }
}
