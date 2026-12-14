/**
 * LOCAL TEST BACKEND ONLY. A tiny stand-in for the parts of Supabase this app
 * uses, backed by a throwaway real Postgres with our migrations:
 *   - REST: GET /rest/v1/<table>?select=*&order=col.asc&col=eq.value
 *           POST /rest/v1/rpc/<function>   (run as the anon role, like prod)
 *   - Realtime: postgres_changes for attendees, matches and photos over WebSocket
 *
 * Lets you click through the kiosk / live teams page without a Supabase
 * project. Run it, then start Vite pointed at it:
 *
 *   npm run local:backend
 *   $env:VITE_SUPABASE_URL='http://127.0.0.1:54321'; $env:VITE_SUPABASE_ANON_KEY='local'; npm run dev
 *
 * Admin PIN for this local database: test-pin-1977. Data is wiped on exit.
 * Test hook: POST /__test/drop-next-assign?times=N makes the next N assign_team
 * calls run but drop their HTTP response (simulates losing the network mid-spin).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type pg from 'pg'
import { WebSocketServer, type WebSocket } from 'ws'
import { startTestDb, TEST_PIN } from './harness'

const PORT = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321)
const TABLES = new Set(['teams', 'attendees', 'matches', 'photos', 'team_counts', 'settings'])
const IDENT = /^[a-z_][a-z0-9_]*$/

const SAMPLE_GUESTS = [
  'Amaya Perera', 'Ben Fernando', 'Chamari Silva', 'Dilan Jayasuriya', 'Eshan Wickramasinghe',
  'Fathima Rizwan', 'Gayan Bandara', 'Hiruni de Mel', 'Isuru Gunawardena', 'Janani Ratnayake',
  'Kavindu Herath', 'Lakmini Dias', 'Malith Senanayake', 'Nadeesha Kumari', 'Oshadi Peiris',
  'Pasan Weerasinghe', 'Rashmi Abeysekera', 'Sachini Mendis', 'Tharindu Rajapaksha', 'Udari Karunaratne',
  'Vihanga Samarasinghe', 'Yasas Wijeratne', 'Zara Ismail',
]

const db = await startTestDb(PORT + 7)
const anon: pg.Client = await db.anonClient()
await anon.query('select public.admin_import_attendees($1, $2)', [TEST_PIN, SAMPLE_GUESTS])

// Change feed: trigger -> NOTIFY -> websocket clients.
await db.admin.query(`
  create or replace function public._local_rt() returns trigger language plpgsql as $$
  begin
    perform pg_notify('local_rt', json_build_object(
      'table', TG_TABLE_NAME, 'type', TG_OP,
      'record', case when TG_OP <> 'DELETE' then to_jsonb(NEW) end,
      'old_record', case when TG_OP <> 'INSERT' then jsonb_build_object('id', OLD.id) end)::text);
    return null;
  end $$;
  create trigger _local_rt after insert or update or delete on public.attendees
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.matches
    for each row execute function public._local_rt();
  create trigger _local_rt after insert or update or delete on public.photos
    for each row execute function public._local_rt();
`)
await db.admin.query('listen local_rt')

let dropAssigns = 0

/* REST -------------------------------------------------------------------- */

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

function pgError(res: ServerResponse, e: { code?: string; message: string; detail?: string; hint?: string }) {
  send(res, e.code === '28P01' ? 403 : 400, { code: e.code ?? null, message: e.message, details: e.detail ?? null, hint: e.hint ?? null })
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = ''
  for await (const chunk of req) raw += chunk
  return raw ? JSON.parse(raw) : {}
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', '*')
  res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS')
  if (req.method === 'OPTIONS') return void res.writeHead(204).end()

  const url = new URL(req.url ?? '/', 'http://local')
  if (req.method === 'POST' && url.pathname === '/__test/drop-next-assign') {
    // ?times=2 also drops the browser's automatic retry, so the app sees a network error.
    dropAssigns = Number(url.searchParams.get('times') ?? 1)
    return send(res, 200, { ok: true, times: dropAssigns })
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
  if (table && TABLES.has(table) && req.method === 'GET') {
    const where: string[] = []
    const params: unknown[] = []
    let order = ''
    for (const [k, v] of url.searchParams) {
      if (k === 'select') continue
      if (k === 'order') {
        order = ' order by ' + v.split(',').map((part) => {
          const [col, dir] = part.split('.')
          if (!IDENT.test(col)) throw new Error('bad order')
          return `${col} ${dir === 'desc' ? 'desc' : 'asc'}`
        }).join(', ')
      } else if (IDENT.test(k) && v.startsWith('eq.')) {
        params.push(v.slice(3))
        where.push(`${k}::text = $${params.length}`)
      }
    }
    try {
      const { rows } = await anon.query(`select * from public.${table}${where.length ? ' where ' + where.join(' and ') : ''}${order}`, params)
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

type Sub = { ws: WebSocket; topic: string; joinRef: string; bindings: { id: number; event: string; table?: string }[] }
const subs = new Set<Sub>()
let bindingId = 1
const wss = new WebSocketServer({ noServer: true })

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/realtime/v1/websocket')) return socket.destroy()
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.on('message', (raw) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw)) as [string, string, string, string, Record<string, unknown>]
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
