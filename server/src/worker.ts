/**
 * Flax's backend: a Cloudflare Worker serving a JSON API under `/api/v1`, with
 * a D1 database in the middle and the applications spreadsheet kept in sync
 * both ways. Sign-in, the allowlist, the history log, every table's REST
 * routes (`/applications`, `/interviews`) and the sheet sync come from pomuku;
 * this file adds what is Flax's own:
 *
 *   POST  /tracker              adds an application, dated
 *   PATCH /tracker/:id          changes one; a final status gets its date
 *   GET   /activity             the changelog: added, deleted, changed status
 *   POST  /files/read | write | delete
 *   POST  /drafting/prompt | answers | complete
 *   POST  /postings             reads job postings from their links
 *
 * Nothing is public: every route needs a person on the `Users` tab, or an
 * access token. Paths and links travel in the body, never in the address,
 * since they name companies and an address ends up in logs.
 */
import { ApiError, createApp, type AppContext, type AppOptions, type Env } from '@lndrstrll/pomuku-server'
import { recentActivity } from './activity.ts'
import { answerQuestions, buildPrompt, complete, type ModelSettings } from './drafting.ts'
import { deleteFile, readFile, writeFile, type FileHost } from './files.ts'
import { fetchPostings } from './postings.ts'
import { schema, TERMINAL_STATUSES, type Status } from './schema.ts'

export interface FlaxEnv extends Env {
  /** The owner's time zone, which decides what day "today" is; UTC when empty. */
  TIME_ZONE?: string
  FILES_URL?: string
  FILES_SECRET?: string
  FILES_FOLDER?: string
  GENERATE_PROVIDER?: string
  GEMINI_API_KEY?: string
  GEMINI_MODEL?: string
  ANTHROPIC_API_KEY?: string
  ANTHROPIC_MODEL?: string
}

type Ctx = AppContext<FlaxEnv>
type Body = Record<string, unknown>

const isFinal = (status: unknown) => TERMINAL_STATUSES.includes(status as Status)

const hostOf = (c: Ctx): FileHost => ({ endpoint: c.env.FILES_URL, secret: c.env.FILES_SECRET, folder: c.env.FILES_FOLDER })
const modelOf = (c: Ctx): ModelSettings => ({
  provider: c.env.GENERATE_PROVIDER,
  geminiKey: c.env.GEMINI_API_KEY,
  geminiModel: c.env.GEMINI_MODEL,
  anthropicKey: c.env.ANTHROPIC_API_KEY,
  anthropicModel: c.env.ANTHROPIC_MODEL,
})

async function sent(c: Ctx): Promise<Body> {
  const body: unknown = await c.req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'the request body must be a json object')
  return body as Body
}

/** The app, with the parts a test replaces (the clock, Google, the sheet, the network) left open. */
export function flax(overrides: Partial<AppOptions<typeof schema, FlaxEnv>> & { fetch?: typeof fetch } = {}) {
  const { fetch: request = (input, init) => fetch(input, init), ...options } = overrides
  const now = options.now ?? (() => new Date())
  const today = (c: Ctx) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: c.env.TIME_ZONE || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now())

  return createApp<typeof schema, FlaxEnv>({
    name: 'flax',
    version: '1.0.0',
    schema,
    routes: (api, { store, allow }) => {
      api.post('/tracker', async (c) => {
        allow(c, 'member', 'write')
        const input: Body = { ...(await sent(c)), createdAt: now().toISOString() }
        input.status ||= 'Draft'
        if (isFinal(input.status)) input.outcomeAt ||= today(c)
        return c.json({ ok: true, row: await store(c, 'applications').create(input, { requestId: c.req.header('x-request-id') }) }, 201)
      })

      api.patch('/tracker/:id', async (c) => {
        allow(c, 'member', 'write')
        const { rev, id: _id, createdAt: _createdAt, ...patch } = await sent(c)
        if (rev !== undefined && !Number.isInteger(rev)) throw new ApiError(400, 'rev must be a whole number')
        const applications = store(c, 'applications')
        const id = c.req.param('id')
        // The day an application ended is stamped once. A date already there
        // outlives a later change (rejected, then withdrawn), and one sent wins.
        if (isFinal(patch.status) && !patch.outcomeAt) {
          const before = await applications.get(id)
          if (before && before.status !== patch.status && !before.outcomeAt) patch.outcomeAt = today(c)
        }
        return c.json({ ok: true, row: await applications.update(id, patch, rev as number | undefined) })
      })

      api.get('/activity', async (c) => {
        allow(c, 'member', 'read')
        return c.json({ ok: true, activity: await recentActivity(c.var.db) })
      })

      api.post('/files/read', async (c) => {
        allow(c, 'member', 'read')
        return c.json({ ok: true, content: await readFile(hostOf(c), (await sent(c)).path, request) })
      })
      api.post('/files/write', async (c) => {
        allow(c, 'member', 'write')
        const { path, content } = await sent(c)
        await writeFile(hostOf(c), path, content, request)
        return c.json({ ok: true })
      })
      api.post('/files/delete', async (c) => {
        allow(c, 'member', 'write')
        await deleteFile(hostOf(c), (await sent(c)).path, request)
        return c.json({ ok: true })
      })

      api.post('/drafting/prompt', async (c) => {
        allow(c, 'member', 'read')
        return c.json({ ok: true, prompt: buildPrompt(await sent(c)) })
      })
      // These write nothing here, but they spend the model's allowance.
      api.post('/drafting/answers', async (c) => {
        allow(c, 'member', 'write')
        return c.json({ ok: true, answers: await answerQuestions(await sent(c), modelOf(c), request) })
      })
      api.post('/drafting/complete', async (c) => {
        allow(c, 'member', 'write')
        return c.json({ ok: true, text: await complete(await sent(c), modelOf(c), request) })
      })

      api.post('/postings', async (c) => {
        allow(c, 'member', 'write')
        return c.json({ ok: true, postings: await fetchPostings((await sent(c)).urls, request) })
      })
    },
    ...options,
  })
}

export default flax()
