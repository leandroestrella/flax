/**
 * The client against the backend itself: the real app from ../server on a D1
 * database from wrangler's local runtime, a pretend Google for sign-in, and a
 * spreadsheet, a file host and a model kept in memory. Nothing is stubbed
 * between the two but the network: every request the client makes is handed
 * to the app.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testBackend } from '../../../server/src/testing'

let server: Awaited<ReturnType<typeof testBackend>>
let requests: string[]
let device: Map<string, string>

/** A visit to the app: its modules loaded afresh, on the same device. */
async function visit(email?: string) {
  vi.resetModules()
  const backend = await import('@/backend')
  const client = await import('./client')
  if (email) await backend.auth.credential(await server.google.sign({ sub: email, email, given_name: 'someone' }))
  else await backend.auth.restore()
  requests = []
  return { ...client, auth: backend.auth }
}

const inSheet = (id: string) => {
  const [header, ...rows] = server.sheet.tabs.Applications!
  const row = rows.find((cells) => cells.includes(id))
  return row && Object.fromEntries(header!.map((name, i) => [name, row[i]]))
}

beforeEach(async () => {
  device = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => device.get(k) ?? null,
    setItem: (k: string, v: string) => { device.set(k, v) },
    removeItem: (k: string) => { device.delete(k) },
    key: (i: number) => [...device.keys()][i] ?? null,
    get length() { return device.size },
  })
  server = await testBackend()
  await server.syncNow()
  requests = []
  vi.stubEnv('VITE_API_URL', 'https://flax.example.workers.dev')
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    requests.push(`${request.method} ${new URL(request.url).pathname.replace('/api/v1', '')}`)
    return server.ask(request)
  })
})
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  await server.dispose()
})

const fresh = { appliedAt: '', status: 'Draft' as const, company: 'Acme', role: 'PM', urlPrimary: '', urlSecondary: '', language: 'en', location: '', workMode: '', contractType: '',
  salaryAsked: '', salaryCurrency: '', salaryPeriod: '', nextActionDate: '', outcomeReason: '', outcomeAt: '', mdPath: '', pdfPaths: [], tags: ['b2b'], screeningQA: [{ question: 'q?', answer: 'a, b' }] }

describe('a visitor', () => {
  it('gets the whole app on invented data, and asks the backend for nothing', async () => {
    const app = await visit()
    const sample = await app.getApplications()
    expect(sample.some((a) => a.id === 'APP-aaa1')).toBe(false)
    const added = await app.addApplication(fresh)
    await app.updateApplication(added.id, { status: 'Applied' })
    await app.saveVoice('mine')
    await app.fetchJobPostings(['https://example.com'])
    await app.generateAnswers({ jd: '', voice: '', profile: await app.getProfile(), cv: '', evidence: [], questions: [{ text: 'q', fewShot: [] }] })
    expect(await app.getActivity()).toHaveLength(2)
    expect(requests).toEqual([])
  })

  it('who signs in to an account not on the list is told so, and is never shown the sample as if it were theirs', async () => {
    const app = await visit('stranger@example.com')
    expect(app.auth.getState()).toMatchObject({ status: 'signed-in', authorized: false })
    await expect(app.getApplications()).rejects.toThrow()
    await expect(app.getVoice()).rejects.toThrow()
  })

  it('starts from the clean sample after someone signs out', async () => {
    const app = await visit()
    const before = (await app.getApplications()).length
    await app.addApplication(fresh)
    await app.auth.credential(await server.google.sign({ sub: 'o', email: 'owner@example.com' }))
    expect(await app.getApplications()).toHaveLength(3)
    await app.auth.signOut()
    expect(await app.getApplications()).toHaveLength(before)
  })
})

describe('the owner', () => {
  it('opens the next visit signed in, with nothing but the session left on the device', async () => {
    const first = await visit('owner@example.com')
    await first.getApplications()
    await first.getInterviews()
    await first.getActivity()
    expect([...device.keys()]).toEqual(['flax.session'])
    expect((await (await visit()).getApplications())).toHaveLength(3)
  })

  it('reads every row in the shape the pages use, with no blanks left null', async () => {
    const app = await visit('owner@example.com')
    const [first, second] = await app.getApplications()
    expect(first).toEqual({
      id: 'APP-aaa1', createdAt: '2026-01-01T09:00:00.000Z', appliedAt: '2026-01-01', status: 'Applied', company: 'Northwind Robotics', role: 'Product Manager',
      urlPrimary: 'https://example.com/pm', urlSecondary: '', language: 'en', location: '', workMode: 'hybrid', contractType: '', salaryAsked: '75000', salaryCurrency: 'EUR',
      salaryPeriod: 'Year', nextActionDate: '', outcomeReason: '', outcomeAt: '', mdPath: 'private/applications/northwind.md', pdfPaths: [], tags: ['robotics', 'b2b'],
      screeningQA: [{ question: 'Notice period?', answer: '30 days, or less' }],
    })
    expect(second).toMatchObject({ createdAt: '', tags: [], pdfPaths: [] })
    expect((await app.getInterviews('APP-aaa2')).map((i) => [i.id, i.round, i.notes])).toEqual([['INT-bbb2', 'final', '']])
  })

  it('adds an application with its file, and changes it, all the way to the sheet', async () => {
    const app = await visit('owner@example.com')
    const added = await app.addApplication(fresh)
    expect(added).toMatchObject({ company: 'Acme', mdPath: `applications/${added.id}.md`, screeningQA: fresh.screeningQA })
    expect(await app.readApplicationMarkdown(added.mdPath)).toContain('# Acme')
    expect([...server.files.keys()]).toEqual([`dev/applications/${added.id}.md`])
    // two saves at once: the second waits for the first, so neither is refused
    await Promise.all([app.updateApplication(added.id, { status: 'Applied' }), app.updateApplication(added.id, { tags: ['a', 'b'] })])
    const last = await app.updateApplication(added.id, { status: 'Rejected', location: '' })
    expect(last).toMatchObject({ status: 'Rejected', tags: ['a', 'b'] })
    expect(last.outcomeAt).toMatch(/^\d{4}-\d\d-\d\d$/)
    await server.settle()
    expect(inSheet(added.id)).toMatchObject({ status: 'Rejected', tags: 'a, b', md_path: added.mdPath })
    expect((await app.getActivity()).slice(0, 2).map((e) => e.detail)).toEqual(['Applied → Rejected', 'Draft → Applied'])
    await app.deleteApplication(added.id)
    expect(await app.getApplications()).toHaveLength(3)
  })

  it('is not allowed to overwrite a change made elsewhere: the row comes back as it stands now', async () => {
    const app = await visit('owner@example.com')
    await app.getApplications()
    server.sheet.edit((tabs) => { tabs.Applications![1]![tabs.Applications![0]!.indexOf('status')] = 'Screening' })
    await server.syncNow()
    const refused = await app.updateApplication('APP-aaa1', { status: 'Ghosted' }).catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(app.OutdatedError)
    expect(String(refused)).toContain('latest')
    expect((refused as InstanceType<typeof app.OutdatedError>).latest).toMatchObject({ id: 'APP-aaa1', status: 'Screening', tags: ['robotics', 'b2b'] })
    // having seen it, the same change goes through
    expect((await app.updateApplication('APP-aaa1', { status: 'Ghosted' })).status).toBe('Ghosted')
  })

  it('keeps interviews', async () => {
    const app = await visit('owner@example.com')
    const added = await app.addInterview({ applicationId: 'APP-aaa3', date: '2026-03-01', round: '1', format: '', contactName: 'Ada', contactRole: '', contactEmail: '', contactPhone: '', notes: '', outcome: '' })
    expect(await app.updateInterview(added.id, { outcome: 'passed' })).toMatchObject({ outcome: 'passed', contactName: 'Ada' })
    expect(await app.getInterviews('APP-aaa3')).toHaveLength(1)
    await app.deleteInterview(added.id)
    expect((await app.getActivity())[0]).toMatchObject({ entityType: 'interview', parentId: 'APP-aaa3', action: 'deleted', label: 'round 1 with Ada' })
  })

  it('keeps the files: text in any language, a letter\'s pdf, and none where there is none', async () => {
    const app = await visit('owner@example.com')
    expect(await app.getVoice()).toBe('')
    await app.saveVoice('così, però — ¿no?')
    expect(await app.getVoice()).toBe('così, però — ¿no?')
    await app.writeCoverLetterPdf('cover-letters/a.pdf', new Uint8Array([37, 80, 68, 70, 0, 255]))
    expect(server.files.get('dev/cover-letters/a.pdf')).toBe('JVBERgD/')
    await app.deleteCoverLetterFiles('cover-letters/a.md', 'cover-letters/a.pdf')
    expect([...server.files.keys()]).toEqual(['dev/memory/voice.md'])
  })

  it('has answers drafted, and sees why when they can\'t be', async () => {
    const app = await visit('owner@example.com')
    const request = { jd: 'jd', voice: '', profile: await app.getProfile(), cv: '', evidence: [], questions: [{ text: 'q', fewShot: [] }] }
    server.model.reply = '{"answers": ["drafted"]}'
    expect(await app.generateAnswers(request)).toEqual(['drafted'])
    expect((await app.buildPrompt(request)).user).toContain('1. q')
    server.model.reply = 'raw'
    expect(await app.completePrompt({ system: '', user: 'u', purpose: 'questions' } as never)).toBe('raw')
    expect((await app.fetchJobPostings(['https://example.com/x']))[0]).toMatchObject({ found: false, error: 'HTTP 404' })
    server.env.GEMINI_API_KEY = undefined
    await expect(app.generateAnswers(request)).rejects.toThrow('copy the prompt')
  })
})
