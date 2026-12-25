/**
 * The backend as tests run it: the real app on a D1 database from wrangler's
 * local runtime, a pretend Google for sign-in, a file host and a model that
 * live in memory, and a spreadsheet kept in memory. Used by this backend's
 * own tests and by the SPA's, which hand it every request their client makes.
 */
import { d1, migrate, type Cell } from '@lndrstrll/pomuku-server'
import { memorySheets, testD1, testGoogle } from '@lndrstrll/pomuku-server/testing'
import { schema } from './schema.ts'
import { flax, type FlaxEnv } from './worker.ts'

export const SYNC_SECRET = 'a-long-sync-secret'
export const FILES_URL = 'https://files.example/files.php'

/** A tab: its headers in an order of its own (columns are found by name), then a row per object. */
function tab(headers: string[], rows: Record<string, Cell>[]): Cell[][] {
  return [headers, ...rows.map((row) => {
    const unknown = Object.keys(row).find((header) => !headers.includes(header))
    if (unknown) throw new Error(`no column ${unknown}`)
    return headers.map((header) => row[header] ?? '')
  })]
}

/**
 * A sheet as the backend before this one left it: dates both as days (46023 is
 * 2026-01-01) and as text, a salary as a bare number, a column of the owner's
 * own, and the old changelog on its `Activity` tab.
 */
export function trackerSheet(): Record<string, Cell[][]> {
  return {
    Applications: tab(
      ['id', 'created_at', 'applied_at', 'status', 'outcome_at', 'company', 'role', 'url_primary', 'url_secondary', 'language', 'location', 'work_mode', 'contract_type',
        'salary_asked', 'salary_currency', 'salary_period', 'next_action_date', 'screening_qa', 'outcome_reason', 'md_path', 'pdf_paths', 'tags', 'notes'],
      [
        { id: 'APP-aaa1', created_at: '2026-01-01T09:00:00.000Z', applied_at: 46023, status: 'Applied', company: 'Northwind Robotics', role: 'Product Manager',
          url_primary: 'https://example.com/pm', language: 'en', work_mode: 'hybrid', salary_asked: 75000, salary_currency: 'EUR', salary_period: 'Year',
          screening_qa: '[{"question":"Notice period?","answer":"30 days, or less"}]', md_path: 'private/applications/northwind.md', tags: 'robotics, b2b', notes: 'mine' },
        { id: 'APP-aaa2', applied_at: '2026-01-05', status: 'Rejected', outcome_at: 46040, company: 'Cobalt Works', role: 'Analyst', language: 'it',
          salary_asked: '€45,000 EUR gross annual', screening_qa: '[]', md_path: 'applications/APP-aaa2.md' },
        { id: 'APP-aaa3', created_at: '2026-02-01T09:00:00.000Z', status: 'Draft', company: 'Meridian Health', role: 'Designer', language: 'es', screening_qa: '[]' },
      ],
    ),
    Interviews: tab(
      ['id', 'application_id', 'date', 'round', 'format', 'contact_name', 'contact_role', 'contact_email', 'contact_phone', 'notes', 'outcome'],
      [
        { id: 'INT-bbb1', application_id: 'APP-aaa1', date: 46030, round: 1, format: 'Meet', contact_name: 'Jamie', contact_phone: 390000000 },
        { id: 'INT-bbb2', application_id: 'APP-aaa2', date: '2026-01-09', round: 'final' },
      ],
    ),
    Activity: tab(
      ['id', 'timestamp', 'entity_type', 'entity_id', 'parent_id', 'action', 'label', 'detail'],
      [
        { id: 'one', timestamp: '2026-01-01T09:00:00.000Z', entity_type: 'application', entity_id: 'APP-aaa1', action: 'created', label: 'Northwind Robotics — Product Manager' },
        { id: 'two', timestamp: '2026-01-02T09:00:00.000Z', entity_type: 'application', entity_id: 'APP-aaa1', action: 'status_changed', label: 'Northwind Robotics — Product Manager', detail: 'Draft → Applied' },
        { id: 'three', timestamp: '2026-01-03T09:00:00.000Z', entity_type: 'interview', entity_id: 'INT-old', parent_id: 'APP-aaa1', action: 'deleted', label: "round 1 with Jamie O'Neil" },
      ],
    ),
    Users: tab(['Email', 'Owner', 'Language', 'Role'], [{ Email: 'owner@example.com', Owner: 'owner' }]),
  }
}

export async function testBackend(options: { tabs?: Record<string, Cell[][]>; now?: () => Date; env?: Partial<FlaxEnv> } = {}) {
  const database = await testD1()
  const google = await testGoogle()
  const env: FlaxEnv = {
    DB: database.binding, GOOGLE_CLIENT_ID: google.clientId, SYNC_SECRET, TIME_ZONE: 'Europe/Rome',
    FILES_URL, FILES_SECRET: 'files-secret', FILES_FOLDER: 'dev', GEMINI_API_KEY: 'model-key', ...options.env,
  }
  await migrate(d1(database.binding), schema)
  const sheet = memorySheets(options.tabs ?? trackerSheet())
  /** The file host's folder: path → base64. */
  const files = new Map<string, string>()
  /** What the model answers next, and what it was asked. */
  const model = { reply: '', asked: [] as { url: string; headers: Headers; body: any }[] }

  /** The world outside: the file host as cpanel/files.php answers, and the models. */
  const outside = (async (input: string, init: RequestInit = {}) => {
    if (input === FILES_URL) {
      if (new Headers(init.headers).get('x-upload-secret') !== env.FILES_SECRET) return Response.json({ ok: false, error: 'bad secret' }, { status: 401 })
      const form = init.body as FormData
      const path = String(form.get('path'))
      if (form.get('action') === 'read') return files.has(path) ? Response.json({ ok: true, content: files.get(path) }) : Response.json({ ok: false, error: 'not found' }, { status: 404 })
      if (form.get('action') === 'write') files.set(path, String(form.get('content')))
      if (form.get('action') === 'delete') files.delete(path)
      return Response.json({ ok: true })
    }
    if (input.includes('generativelanguage') || input.includes('anthropic')) {
      model.asked.push({ url: input, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) })
      return Response.json(input.includes('anthropic') ? { content: [{ type: 'text', text: model.reply }] } : { candidates: [{ content: { parts: [{ text: model.reply }] } }] })
    }
    return new Response('', { status: 404 })
  }) as unknown as typeof fetch

  const app = flax({ verifyGoogleToken: google.verify, sheets: () => sheet, fetch: outside, ...(options.now ? { now: options.now } : {}) })
  const deferred: Promise<unknown>[] = []
  const context = { waitUntil: (work: Promise<unknown>) => void deferred.push(work), passThroughOnException() {} } as unknown as ExecutionContext

  /** A request to the app, as the network would deliver it. */
  const ask = (input: RequestInfo | URL, init?: RequestInit) => app.fetch(new Request(input, init), env, context)

  async function call(method: string, path: string, given: { token?: string; body?: unknown; secret?: string } = {}) {
    const headers: Record<string, string> = {}
    if (given.token) headers.authorization = `Bearer ${given.token}`
    if (given.secret) headers['x-sync-secret'] = given.secret
    if (given.body !== undefined) headers['content-type'] = 'application/json'
    const response = await ask(`https://api.example/api/v1${path}`, { method, headers, body: given.body === undefined ? undefined : JSON.stringify(given.body) })
    return { status: response.status, json: (await response.json()) as any }
  }

  return {
    app, env, google, sheet, files, model, ask, call,
    db: d1(database.binding),
    /** Waits for whatever was left running after the answers so far (the push to the sheet). */
    async settle() {
      while (deferred.length) await deferred.shift()
    },
    /** The sheet's "Sync now": asks until there is nothing more. */
    async syncNow() {
      for (let round = 0; round < 20; round++) {
        const { json } = await call('POST', '/sync', { secret: SYNC_SECRET })
        if (json.done !== false) return json
      }
    },
    signIn: async (email = 'owner@example.com') => (await call('POST', '/session', { body: { credential: await google.sign({ email }) } })).json.token as string,
    dispose: database.dispose,
  }
}
