/**
 * LOCAL TEST BACKEND ONLY. A tiny stand-in for the parts of Supabase this app
 * uses, backed by a throwaway real Postgres with our migrations:
 *   - REST: GET /rest/v1/<table>?select=*&order=col.asc&col=eq.value
 *           POST /rest/v1/rpc/<function>   (run as the anon role, like prod)
 *           HEAD with Prefer: count=exact, filters eq/lt/gt/in, limit/offset
 *           POST /rest/v1/photos   (insert, as anon, so RLS applies)
 *   - Storage: POST /storage/v1/object/party-photos/<name> (raw body, RLS via
 *           storage.objects), GET /storage/v1/object/public/party-photos/<name>,
 *           DELETE /storage/v1/object/party-photos {prefixes} (remove, RLS applies)
 *   - Realtime: postgres_changes for attendees, matches, photos, teams and team_scores, plus
 *           broadcast relay, over WebSocket
 *
 * Lets you click through the kiosk / live teams page without a Supabase
 * project. Run it, then start Vite pointed at it:
 *
 *   npm run local:backend
 *   $env:VITE_SUPABASE_URL='http://127.0.0.1:54321'; $env:VITE_SUPABASE_ANON_KEY='local'; npm run dev
 *
 * Admin PIN for this local database: test-pin-1977. Data is wiped on exit.
 * Test hooks:
 *   POST /__test/drop-next-assign?times=N  next N assign_team calls run but drop
 *        their HTTP response (simulates losing the network mid-spin)
 *   POST /__test/fail-uploads?times=N       next N storage uploads answer 503
 *   POST /__test/upload-delay?ms=N          slow every upload down (see progress)
 *   GET  /__test/fixtures/<file>            serves files from $LOCAL_FIXTURES_DIR
 */
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { basename, join } from 'node:path'
import type pg from 'pg'
import { WebSocketServer, type WebSocket } from 'ws'
import { startTestDb, TEST_PIN } from './harness'

const PORT = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321)
const TABLES = new Set(['teams', 'attendees', 'matches', 'photos', 'team_counts', 'settings', 'games', 'team_scores', 'votes'])
const IDENT = /^[a-z_][a-z0-9_]*$/

const SAMPLE_GUESTS = [
  'Amaya Perera', 'Ben Fernando', 'Chamari Silva', 'Dilan Jayasuriya', 'Eshan Wickramasinghe',
  'Fathima Rizwan', 'Gayan Bandara', 'Hiruni de Mel', 'Isuru Gunawardena', 'Janani Ratnayake',
  'Kavindu Herath', 'Lakmini Dias', 'Malith Senanayake', 'Nadeesha Kumari', 'Oshadi Peiris',
  'Pasan Weerasinghe', 'Rashmi Abeysekera', 'Sachini Mendis', 'Tharindu Rajapaksha', 'Udari Karunaratne',
  'Vihanga Samarasinghe', 'Yasas Wijeratne', 'Zara Ismail',
]

const db = await startTestDb(PORT + 7)
// Several anon connections, so simultaneous requests really run in parallel (load tests).
const anonConns: pg.Client[] = await Promise.all(Array.from({ length: 8 }, () => db.anonClient()))
let nextConn = 0
const anon = { query: (sql: string, params?: unknown[]) => anonConns[nextConn++ % anonConns.length].query(sql, params) }
await anon.query('select public.admin_import_attendees($1, $2)', [TEST_PIN, SAMPLE_GUESTS])

// Change feed: trigger -> NOTIFY -> websocket clients.
await db.admin.query(`
  create or replace function public._local_rt() returns trigger language plpgsql as $$
  begin
    perform pg_notify('local_rt', json_build_object(
      'table', TG_TABLE_NAME, 'type', TG_OP,
      'record', case when TG_OP <> 'DELETE' then to_jsonb(NEW) end,
      'old_record', case when TG_OP <> 'INSERT' then to_jsonb(OLD) end)::text);
    return null;
  end $$;
  create trigger _local_rt after insert or update or delete on public.attendees
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.matches
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.photos
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.teams
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.team_scores
    for each row execute function public._local_rt();
`)
await db.admin.query('listen local_rt')

let dropAssigns = 0
let failUploads = 0
let uploadDelay = 0
const objects = new Map<string, { body: Buffer; type: string }>()
const FIXTURES = process.env.LOCAL_FIXTURES_DIR

/* REST -------------------------------------------------------------------- */

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function pgError(res: ServerResponse, e: { code?: string; message: string; detail?: string; hint?: string }) {
  send(res, e.code === '28P01' ? 403 : 400, { code: e.code ?? null, message: e.message, details: e.detail ?? null, hint: e.hint ?? null })
}

async function readRaw(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const raw = (await readRaw(req)).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

/** PostgREST-style filter value -> SQL condition (params appended). */
function filterSql(col: string, v: string, params: unknown[]): string | null {
  const op = v.slice(0, v.indexOf('.'))
  const val = v.slice(v.indexOf('.') + 1)
  const ops: Record<string, string> = { eq: '=', lt: '<', gt: '>', lte: '<=', gte: '>=', neq: '<>' }
  if (op in ops) {
    params.push(val)
    return op === 'eq' || op === 'neq' ? `${col}::text ${ops[op]} $${params.length}` : `${col} ${ops[op]} $${params.length}`
  }
  if (op === 'in') {
    const list = val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''))
    params.push(list)
    return `${col}::text = any($${params.length})`
  }
  return null
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('access-control-allow-origin', '*')
  // Explicit list, like real Supabase: browsers don't let '*' cover Authorization.
  res.setHeader('access-control-allow-headers', 'authorization, apikey, content-type, x-client-info, x-upsert, cache-control, prefer, range, accept-profile, content-profile, x-supabase-api-version')
  res.setHeader('access-control-allow-methods', 'GET,HEAD,POST,PATCH,DELETE,OPTIONS')
  res.setHeader('access-control-expose-headers', 'content-range')
  if (req.method === 'OPTIONS') return void res.writeHead(204).end()

  const url = new URL(req.url ?? '/', 'http://local')
  if (req.method === 'POST' && url.pathname === '/__test/drop-next-assign') {
    // ?times=2 also drops the browser's automatic retry, so the app sees a network error.
    dropAssigns = Number(url.searchParams.get('times') ?? 1)
    return send(res, 200, { ok: true, times: dropAssigns })
  }

  if (req.method === 'POST' && url.pathname === '/__test/fail-uploads') {
    failUploads = Number(url.searchParams.get('times') ?? 1)
    return send(res, 200, { ok: true, times: failUploads })
  }
  if (req.method === 'POST' && url.pathname === '/__test/upload-delay') {
    uploadDelay = Number(url.searchParams.get('ms') ?? 0)
    return send(res, 200, { ok: true, ms: uploadDelay })
  }
  if (req.method === 'GET' && url.pathname.startsWith('/__test/fixtures/') && FIXTURES) {
    try {
      const file = basename(decodeURIComponent(url.pathname.slice('/__test/fixtures/'.length)))
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      return void res.end(readFileSync(join(FIXTURES, file)))
    } catch {
      return send(res, 404, { message: 'no such fixture' })
    }
  }

  const pub = url.pathname.match(/^\/storage\/v1\/object\/public\/(.+)$/)
  if (pub && req.method === 'GET') {
    const obj = objects.get(decodeURIComponent(pub[1]))
    if (!obj) return send(res, 404, { statusCode: '404', error: 'not_found', message: 'Object not found' })
    res.writeHead(200, { 'content-type': obj.type, 'content-length': obj.body.length, 'cache-control': 'public, max-age=31536000' })
    return void res.end(obj.body)
  }
  const upload = url.pathname.match(/^\/storage\/v1\/object\/([a-z0-9-]+)\/(.+)$/)
  if (upload && req.method === 'POST') {
    const [, bucket, name] = upload
    const rawBody = await readRaw(req)
    if (uploadDelay) await new Promise((r) => setTimeout(r, uploadDelay))
    if (failUploads > 0) {
      failUploads--
      console.log('[test] failing an upload with 503')
      return send(res, 503, { statusCode: '503', error: 'Service Unavailable', message: 'test failure' })
    }
    let type = String(req.headers['content-type'] ?? '').split(';')[0]
    let body = rawBody
    // supabase-js sends Blobs as multipart/form-data: take the part that carries a file.
    const boundary = String(req.headers['content-type'] ?? '').match(/boundary=(?:"([^"]+)"|([^;]+))/)
    if (type === 'multipart/form-data' && boundary) {
      const sep = Buffer.from(`--${boundary[1] ?? boundary[2]}`)
      let at = rawBody.indexOf(sep)
      while (at !== -1) {
        const next = rawBody.indexOf(sep, at + sep.length)
        if (next === -1) break
        const part = rawBody.subarray(at + sep.length + 2, next - 2) // skip CRLF after sep, before next
        const headEnd = part.indexOf('\r\n\r\n')
        const head = part.subarray(0, headEnd).toString('utf8')
        const ct = head.match(/content-type:\s*([^\r\n;]+)/i)
        if (ct) {
          type = ct[1].trim()
          body = part.subarray(headEnd + 4)
          break
        }
        at = next
      }
    }
    const { rows: [b] } = await db.admin.query('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucket])
    if (!b) return send(res, 400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
    if (body.length > Number(b.file_size_limit)) return send(res, 400, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' })
    if (b.allowed_mime_types && !b.allowed_mime_types.includes(type)) return send(res, 400, { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` })
    try {
      await anon.query("insert into storage.objects (bucket_id, name, metadata) values ($1, $2, jsonb_build_object('size', $3::bigint, 'mimetype', $4::text))", [bucket, name, body.length, type])
    } catch (e) {
      const err = e as { code?: string; message: string }
      if (err.code === '23505') return send(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
      return send(res, 400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
    }
    objects.set(`${bucket}/${name}`, { body, type })
    return send(res, 200, { Key: `${bucket}/${name}` })
  }

  // Storage remove(): DELETE /storage/v1/object/<bucket> {prefixes: [...]}, under RLS like the real API.
  const removeAt = url.pathname.match(/^\/storage\/v1\/object\/([a-z0-9-]+)\/?$/)
  if (removeAt && req.method === 'DELETE') {
    const bucket = removeAt[1]
    const { prefixes } = (await readBody(req)) as { prefixes?: string[] }
    const { rows } = await anon.query(
      'delete from storage.objects where bucket_id = $1 and name = any($2) returning name, bucket_id',
      [bucket, prefixes ?? []],
    )
    for (const r of rows) objects.delete(`${bucket}/${r.name}`)
    return send(res, 200, rows)
  }

  const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)
  if (rpc && req.method === 'POST') {
    const fn = rpc[1]
    const args = (await readBody(req)) as Record<string, unknown>
    const keys = Object.keys(args).filter((k) => IDENT.test(k))
    const call = `public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`
    try {
      const { rows: meta } = await db.admin.query('select bool_or(proretset) as set from pg_proc where proname = $1', [fn])
      const sql = meta[0]?.set
        ? `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as j from ${call} r`
        : `select to_jsonb(r) as j from ${call} r`
      const { rows } = await anon.query(sql, keys.map((k) => args[k]))
      if (fn === 'assign_team' && dropAssigns > 0) {
        dropAssigns--
        console.log('[test] assign_team ran, dropping the response')
        return void req.socket.destroy()
      }
      return send(res, 200, rows[0]?.j ?? null)
    } catch (e) {
      return pgError(res, e as never)
    }
  }

  const table = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1]
  if (table === 'photos' && req.method === 'POST') {
    const body = (await readBody(req)) as Record<string, unknown> | Record<string, unknown>[]
    const rowsIn = Array.isArray(body) ? body : [body]
    const out: unknown[] = []
    try {
      for (const row of rowsIn) {
        const cols = Object.keys(row).filter((k) => IDENT.test(k))
        const { rows } = await anon.query(
          `insert into public.photos (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
          cols.map((k) => row[k]),
        )
        out.push(rows[0])
      }
    } catch (e) {
      return pgError(res, e as never)
    }
    if (!String(req.headers.prefer ?? '').includes('return=representation')) return void res.writeHead(201).end()
    return send(res, 201, out)
  }
  if (table && TABLES.has(table) && (req.method === 'GET' || req.method === 'HEAD')) {
    const where: string[] = []
    const params: unknown[] = []
    let order = ''
    let limit = ''
    for (const [k, v] of url.searchParams) {
      if (k === 'select') continue
      if (k === 'limit' || k === 'offset') {
        limit += ` ${k} ${Math.max(0, Number(v) | 0)}`
        continue
      }
      if (k === 'order') {
        order = ' order by ' + v.split(',').map((part) => {
          const [col, dir] = part.split('.')
          if (!IDENT.test(col)) throw new Error('bad order')
          return `${col} ${dir === 'desc' ? 'desc' : 'asc'}`
        }).join(', ')
      } else if (IDENT.test(k)) {
        const cond = filterSql(k, v, params)
        if (cond) where.push(cond)
      }
    }
    try {
      const whereSql = where.length ? ' where ' + where.join(' and ') : ''
      if (String(req.headers.prefer ?? '').includes('count=exact')) {
        const { rows: [{ n }] } = await anon.query(`select count(*)::int as n from public.${table}${whereSql}`, params)
        res.setHeader('content-range', `*/${n}`)
        if (req.method === 'HEAD') return void res.writeHead(200).end()
      }
      const { rows } = await anon.query(`select * from public.${table}${whereSql}${order}${limit}`, params)
      if ((req.headers.accept ?? '').includes('vnd.pgrst.object')) {
        return rows.length === 1 ? send(res, 200, rows[0]) : send(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: null, hint: null })
      }
      return send(res, 200, rows)
    } catch (e) {
      return pgError(res, e as never)
    }
  }
  send(res, 404, { message: 'not found in local stub' })
}

const server = createServer((req, res) => {
  handle(req, res).catch((e) => send(res, 500, { message: String(e) }))
})

/* Realtime (Phoenix protocol, vsn 2.0.0 JSON arrays) ------------------------ */

/**
 * realtime-js sends user broadcasts as a binary frame (kind 3 = userBroadcastPush):
 * kind, joinRef len, ref len, topic len, event len, metadata len, encoding (1 = JSON),
 * then those strings, then the payload. Returned in the JSON message shape.
 */
function decodeBinaryPush(buf: Buffer): [string | null, string | null, string, string, Record<string, unknown>] {
  if (buf[0] !== 3) throw new Error(`unsupported binary kind ${buf[0]}`)
  const [joinLen, refLen, topicLen, eventLen, metaLen, encoding] = [buf[1], buf[2], buf[3], buf[4], buf[5], buf[6]]
  let o = 7
  const take = (n: number) => buf.subarray(o, (o += n)).toString('utf8')
  const joinRef = take(joinLen)
  const ref = take(refLen)
  const topic = take(topicLen)
  const event = take(eventLen)
  take(metaLen)
  const rest = buf.subarray(o)
  const payload = encoding === 1 ? JSON.parse(rest.toString('utf8') || '{}') : {}
  return [joinRef || null, ref || null, topic, 'broadcast', { type: 'broadcast', event, payload }]
}

type Sub = { ws: WebSocket; topic: string; joinRef: string | null; bindings: { id: number; event: string; table?: string }[] }
const subs = new Set<Sub>()
let bindingId = 1
const wss = new WebSocketServer({ noServer: true })

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/realtime/v1/websocket')) return socket.destroy()
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.on('message', (raw, isBinary) => {
      let msg: [string | null, string | null, string, string, Record<string, unknown>]
      try {
        msg = isBinary ? decodeBinaryPush(raw as Buffer) : JSON.parse(String(raw))
      } catch (e) {
        console.log('[realtime] ignoring a frame it could not read:', (e as Error).message)
        return
      }
      const [joinRef, ref, topic, event, payload] = msg
      const reply = (response: object = {}) => ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }]))
      if (event === 'heartbeat') return reply()
      if (event === 'phx_join') {
        const wanted = ((payload.config as { postgres_changes?: { event: string; schema: string; table?: string; filter?: string }[] })?.postgres_changes ?? [])
        const bindings = wanted.map((w) => ({ ...w, id: bindingId++ }))
        subs.add({ ws, topic, joinRef, bindings })
        return reply({ postgres_changes: bindings })
      }
      if (event === 'phx_leave') {
        for (const s of subs) if (s.ws === ws && s.topic === topic) subs.delete(s)
        return reply()
      }
      if (event === 'broadcast') {
        for (const s of subs) {
          if (s.topic === topic && s.ws !== ws) s.ws.send(JSON.stringify([null, null, topic, 'broadcast', payload]))
        }
        if (ref) reply()
        return
      }
      if (event === 'access_token') return
    })
    ws.on('close', () => {
      for (const s of subs) if (s.ws === ws) subs.delete(s)
    })
  })
})

db.admin.on('notification', (n) => {
  const change = JSON.parse(n.payload ?? '{}') as { table: string; type: string; record: unknown; old_record: unknown }
  for (const s of subs) {
    const ids = s.bindings
      .filter((b) => (!b.table || b.table === change.table) && (b.event === '*' || b.event === change.type))
      .map((b) => b.id)
    if (!ids.length) continue
    s.ws.send(JSON.stringify([s.joinRef, null, s.topic, 'postgres_changes', {
      ids,
      data: { schema: 'public', table: change.table, commit_timestamp: new Date().toISOString(), type: change.type, columns: [], record: change.record, old_record: change.old_record, errors: null },
    }]))
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Local Supabase stub ready on http://127.0.0.1:${PORT}  (admin PIN: ${TEST_PIN}, ${SAMPLE_GUESTS.length} sample guests)`)
})

const shutdown = async () => {
  server.close()
  await db.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
