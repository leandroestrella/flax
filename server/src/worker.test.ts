import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { planHistory } from '../scripts/move-history.ts'
import { testBackend } from './testing.ts'

type Backend = Awaited<ReturnType<typeof testBackend>>
let clock = new Date('2026-03-01T10:00:00Z')
let server: Backend
let token: string

beforeEach(async () => {
  clock = new Date('2026-03-01T10:00:00Z')
  server = await testBackend({ now: () => clock })
  await server.syncNow()
  token = await server.signIn()
})
afterEach(() => server.dispose())

const post = (path: string, body: unknown) => server.call('POST', path, { token, body })
const patch = (id: string, body: unknown) => server.call('PATCH', `/tracker/${id}`, { token, body })
const activity = async () => (await server.call('GET', '/activity', { token })).json.activity as Record<string, string>[]
/** A row of a tab by its id, as header → cell. */
const inSheet = (tab: string, id: string) => {
  const [header, ...rows] = server.sheet.tabs[tab]!
  const row = rows.find((cells) => cells.includes(id))
  return row && Object.fromEntries(header!.map((name, i) => [name, row[i]]))
}

describe('the sheet', () => {
  it('is imported whole, whatever each cell was kept as, with nothing refused', async () => {
    const { rows } = (await server.call('GET', '/applications', { token })).json
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({
      id: 'APP-aaa1', status: 'Applied', appliedAt: '2026-01-01', workMode: 'hybrid', salaryAsked: '75000', tags: ['robotics', 'b2b'],
      screeningQA: [{ question: 'Notice period?', answer: '30 days, or less' }], mdPath: 'private/applications/northwind.md', pdfPaths: null,
    })
    expect(rows[1]).toMatchObject({ appliedAt: '2026-01-05', outcomeAt: '2026-01-18', createdAt: null, screeningQA: [] })
    const interviews = (await server.call('GET', '/interviews', { token })).json.rows
    expect(interviews.map((row: any) => [row.date, row.round, row.contactPhone])).toEqual([['2026-01-08', '1', '390000000'], ['2026-01-09', 'final', null]])
    expect(server.sheet.tabs.Validation?.slice(1) ?? []).toEqual([])
  })

  it('gets every save, cell by cell, and keeps the columns of its own', async () => {
    const before = inSheet('Applications', 'APP-aaa1')
    await patch('APP-aaa1', { status: 'Screening', salaryAsked: '3/4', nextActionDate: '2026-03-05' })
    await server.settle()
    expect(inSheet('Applications', 'APP-aaa1')).toEqual({ ...before, status: 'Screening', salary_asked: '3/4', next_action_date: 46086 })
  })

  it("brings in a person's edit, which the changelog shows when it's a status", async () => {
    server.sheet.edit((tabs) => {
      const [header, row] = tabs.Applications!
      row![header!.indexOf('status')] = 'Interviewing'
      row![header!.indexOf('location')] = 'Lisbon'
    })
    await server.syncNow()
    expect((await server.call('GET', '/applications/APP-aaa1', { token })).json.row).toMatchObject({ status: 'Interviewing', location: 'Lisbon' })
    expect((await activity())[0]).toMatchObject({ action: 'status_changed', detail: 'Applied → Interviewing' })
  })
})

describe('the tracker', () => {
  it('adds an application, dated, under an id of its own', async () => {
    const { status, json } = await post('/tracker', { company: 'Acme', role: 'PM', status: '', createdAt: 'never', tags: ['a'], screeningQA: [] })
    expect(status).toBe(201)
    expect(json.row).toMatchObject({ company: 'Acme', status: 'Draft', createdAt: '2026-03-01T10:00:00.000Z', outcomeAt: null, tags: ['a'] })
    expect(json.row.id).toMatch(/^APP-[0-9a-z]+$/)
    await server.settle()
    expect(inSheet('Applications', json.row.id)).toMatchObject({ company: 'Acme', status: 'Draft', screening_qa: '[]', tags: 'a' })
  })

  it('refuses one without a company, a role or a known status', async () => {
    expect(await post('/tracker', { company: ' ', role: 'PM' })).toMatchObject({ status: 422, json: { error: 'company is required' } })
    expect((await post('/tracker', { company: 'Acme' })).status).toBe(422)
    expect((await post('/tracker', { company: 'Acme', role: 'PM', status: 'Hired' })).status).toBe(422)
    expect((await post('/tracker', { company: 'Acme', role: 'PM', screeningQA: [{ q: 1 }] })).status).toBe(422)
  })

  it('stamps the day an application ends, in the owner\'s time zone, once', async () => {
    clock = new Date('2026-03-01T23:30:00Z') // already the 2nd in Rome
    expect((await patch('APP-aaa1', { status: 'Rejected' })).json.row.outcomeAt).toBe('2026-03-02')
    clock = new Date('2026-03-20T10:00:00Z')
    expect((await patch('APP-aaa1', { status: 'Withdrawn', outcomeAt: '' })).json.row.outcomeAt).toBeNull()
    expect((await patch('APP-aaa1', { status: 'Ghosted' })).json.row.outcomeAt).toBe('2026-03-20')
    expect((await patch('APP-aaa1', { status: 'Rejected' })).json.row.outcomeAt).toBe('2026-03-20')
    expect((await patch('APP-aaa3', { status: 'Rejected', outcomeAt: '2026-02-20' })).json.row.outcomeAt).toBe('2026-02-20')
    expect((await post('/tracker', { company: 'Acme', role: 'PM', status: 'Ghosted' })).json.row.outcomeAt).toBe('2026-03-20')
  })

  it('never changes an id or the moment of adding, and refuses a save from an outdated copy', async () => {
    const saved = await patch('APP-aaa1', { id: 'APP-x', createdAt: 'x', company: 'Northwind', rev: 1 })
    expect(saved.json.row).toMatchObject({ id: 'APP-aaa1', createdAt: '2026-01-01T09:00:00.000Z', company: 'Northwind', rev: 2 })
    expect((await patch('APP-aaa1', { company: 'Other', rev: 1 })).status).toBe(409)
    expect((await patch('APP-nope', { company: 'Other' })).status).toBe(404)
  })
})

describe('the changelog', () => {
  it('shows what was added, deleted or changed status, and no other edit', async () => {
    const add = await post('/interviews', { applicationId: 'APP-aaa1', round: '2', contactName: 'Ada' })
    await patch('APP-aaa1', { company: 'Northwind; status: x' })
    await patch('APP-aaa1', { status: 'Final / Offer', location: 'Rome' })
    await server.call('DELETE', `/interviews/${add.json.row.id}`, { token })
    await server.call('DELETE', '/applications/APP-aaa3', { token })
    expect((await activity()).slice(0, 4).map(({ entityType, entityId, parentId, action, label, detail }) => [entityType, entityId, parentId, action, label, detail])).toEqual([
      ['application', 'APP-aaa3', '', 'deleted', 'Meridian Health — Designer', ''],
      ['interview', add.json.row.id, 'APP-aaa1', 'deleted', 'round 2 with Ada', ''],
      ['application', 'APP-aaa1', '', 'status_changed', 'Northwind; status: x — Product Manager', 'Applied → Final / Offer'],
      ['interview', add.json.row.id, 'APP-aaa1', 'created', 'round 2 with Ada', ''],
    ])
  })

  it('carries on from the old one, in place of the import\'s own entries', async () => {
    expect(await activity()).toHaveLength(5) // what the import logged: three applications, two interviews
    const { sql, entries, notes } = planHistory(server.sheet.tabs.Activity!, 'owner')
    expect([entries, notes]).toEqual([3, []])
    const run = async () => { for (const line of sql.split('\n').filter(Boolean)) await server.db.query(line) }
    await run()
    await post('/tracker', { company: 'Acme', role: 'PM' })
    const wanted = [
      ['created', 'Acme — PM', '', ''],
      ['deleted', "round 1 with Jamie O'Neil", 'APP-aaa1', ''],
      ['status_changed', 'Northwind Robotics — Product Manager', '', 'Draft → Applied'],
      ['created', 'Northwind Robotics — Product Manager', '', ''],
    ]
    const shown = async () => (await activity()).map(({ action, label, parentId, detail }) => [action, label, parentId, detail])
    expect(await shown()).toEqual(wanted)
    await run() // again: nothing doubled, nothing of the new log lost
    expect(await shown()).toEqual(wanted)
  })
})

describe('who may do what', () => {
  it('nothing answers a stranger', async () => {
    const outsider = await server.signIn('stranger@example.com')
    for (const [method, path] of [
      ['GET', '/applications'], ['GET', '/applications/APP-aaa1'], ['GET', '/interviews'], ['GET', '/activity'], ['GET', '/history'], ['GET', '/users'],
      ['POST', '/tracker'], ['PATCH', '/tracker/APP-aaa1'], ['POST', '/interviews'], ['DELETE', '/applications/APP-aaa1'],
      ['POST', '/files/read'], ['POST', '/files/write'], ['POST', '/files/delete'],
      ['POST', '/drafting/prompt'], ['POST', '/drafting/answers'], ['POST', '/drafting/complete'], ['POST', '/postings'],
    ] as const) {
      for (const asked of [undefined, outsider, 'pms_made-up']) {
        const { status, json } = await server.call(method, path, { ...(asked ? { token: asked } : {}), ...(method === 'GET' || method === 'DELETE' ? {} : { body: { path: 'memory/profile.json' } }) })
        expect([401, 403], `${method} ${path}`).toContain(status)
        expect(json.ok).toBe(false)
      }
    }
    expect(server.files.size).toBe(0)
    expect(server.model.asked).toEqual([])
  })
})

describe('files', () => {
  it('are written, read and deleted under the instance\'s own folder', async () => {
    expect((await post('/files/write', { path: 'memory/voice.md', content: btoa('direct') })).status).toBe(200)
    expect([...server.files]).toEqual([['dev/memory/voice.md', btoa('direct')]])
    expect((await post('/files/read', { path: 'memory/voice.md' })).json.content).toBe(btoa('direct'))
    expect((await post('/files/write', { path: 'memory/voice.md', content: '' })).status).toBe(200)
    expect((await post('/files/read', { path: 'memory/voice.md' })).json).toEqual({ ok: true, content: '' })
    await post('/files/delete', { path: 'memory/voice.md' })
    expect(await post('/files/read', { path: 'memory/voice.md' })).toMatchObject({ status: 404, json: { error: 'file not found' } })
  })

  it('refuse a name the host could run or be configured by, and take the ones the app uses', async () => {
    for (const path of ['.htaccess', 'applications/.htaccess', '.user.ini', 'a.php', 'a.PHP', 'cv.php.pdf', 'a.phtml', 'x.phar/a.md', 'run.cgi']) {
      for (const action of ['write', 'read', 'delete']) expect((await post(`/files/${action}`, { path, content: 'AAAA' })).status, path).toBe(422)
    }
    expect(server.files.size).toBe(0)
    for (const path of ['applications/APP-1.md', 'cover-letters/APP-1-en.pdf', 'memory/cv_en.md', 'guided/APP-1.json', 'cv/2026.12-en.pdf']) {
      expect((await post('/files/write', { path, content: 'AAAA' })).status, path).toBe(200)
      await post('/files/delete', { path })
    }
  })

  it('refuse a path that would leave the folder', async () => {
    for (const path of ['../secret', '/etc/passwd', 'a/../b', 'a//b', './a', 'a b', 'a\n', '', null, 'x'.repeat(256)]) {
      expect((await post('/files/write', { path, content: 'AAAA' })).status, String(path)).toBe(422)
    }
    expect(server.files.size).toBe(0)
  })

  it('say when the host refuses', async () => {
    server.env.FILES_SECRET = undefined
    expect((await post('/files/read', { path: 'a.md' })).status).toBe(503)
  })
})

describe('drafting', () => {
  const request = { jd: 'We need a PM.', voice: '- be direct', profile: { noticePeriod: '30 days' }, cv: '# CV', evidence: [], questions: [{ text: 'Notice period?', fewShot: [] }] }

  it('answers every question in one call, with the key out of the address', async () => {
    server.model.reply = '```json\n{"answers": ["30 days"]}\n```'
    expect((await post('/drafting/answers', request)).json.answers).toEqual(['30 days'])
    const [asked] = server.model.asked
    expect(asked!.url).not.toContain('model-key')
    expect(asked!.headers.get('x-goog-api-key')).toBe('model-key')
    expect(asked!.body.contents[0].parts[0].text).toContain('1. Notice period?')
  })

  it('writes the prompt with no model at all', async () => {
    const { prompt } = (await post('/drafting/prompt', request)).json
    expect(prompt.system).toContain('be direct')
    expect(prompt.user).toContain('We need a PM.')
    expect(server.model.asked).toEqual([])
    expect((await post('/drafting/prompt', { questions: [] })).status).toBe(422)
  })

  it('reads screenshots with a prompt of the app\'s own', async () => {
    server.model.reply = '{"questions": []}'
    expect((await post('/drafting/complete', { system: 's', user: 'u', images: [{ mimeType: 'image/png', data: 'AAAA' }] })).json.text).toBe('{"questions": []}')
    expect(server.model.asked[0]!.body.contents[0].parts).toEqual([{ inline_data: { mime_type: 'image/png', data: 'AAAA' } }, { text: 'u' }])
  })
})
