/**
 * Client tests in MOCK mode (no VITE_API_URL configured → hasBackend is false).
 * These verify the offline in-memory store the UI develops against.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  __resetMockStore,
  addApplication,
  addInterview,
  deleteApplication,
  deleteInterview,
  fetchMe,
  generateAnswers,
  getApplications,
  getCv,
  getEvidence,
  getInterviews,
  getProfile,
  getQuestionBank,
  getVoice,
  readApplicationMarkdown,
  saveCv,
  saveEvidence,
  saveProfile,
  saveQuestionBank,
  saveVoice,
  setDemoMode,
  updateApplication,
  updateInterview,
  writeApplicationMarkdown,
} from './client'
import { EMPTY_PROFILE, emptyLocalizedText, type NewApplication, type NewInterview } from './types'

afterEach(() => __resetMockStore())

const draftApplication = (over: Partial<NewApplication> = {}): NewApplication => ({
  appliedAt: '',
  status: 'Draft',
  company: 'Test Co',
  role: 'Test Role',
  urlPrimary: '',
  urlSecondary: '',
  language: 'en',
  cvVariant: 'en',
  location: '',
  workMode: '',
  contractType: '',
  salaryAsked: null,
  salaryCurrency: '',
  salaryPeriod: '',
  nextActionDate: '',
  outcomeReason: '',
  outcomeAt: '',
  mdPath: '',
  pdfPaths: [],
  tags: [],
  screeningQA: [],
  ...over,
})

describe('fetchMe', () => {
  it('reports a fake authorized identity with no backend', async () => {
    const me = await fetchMe()
    expect(me).toEqual({ authorized: true, email: 'dev@local', owner: 'leandro', reason: '' })
  })
})

describe('applications', () => {
  it('getApplications returns the fixtures', async () => {
    const apps = await getApplications()
    expect(apps.length).toBeGreaterThan(0)
  })

  it('addApplication assigns an id and created_at, and persists it', async () => {
    const app = await addApplication(draftApplication({ company: 'Acme' }))
    expect(app.id).toMatch(/^APP-/)
    expect(app.createdAt).toBeTruthy()
    const apps = await getApplications()
    expect(apps.some((a) => a.id === app.id)).toBe(true)
  })

  it('addApplication also generates and stores a markdown file', async () => {
    const app = await addApplication(draftApplication({ company: 'Acme' }))
    expect(app.mdPath).toBe(`applications/${app.id}.md`)
    const content = await readApplicationMarkdown(app.mdPath)
    expect(content).toContain('# Acme')
  })

  it('reads and writes a legacy private/-prefixed mdPath at its real, unprefixed location', async () => {
    // The 331 applications migrated from the old tracking doc stored `private/applications/<slug>.md`
    // in their md_path — one level too deep for the file API, which is already rooted at private/.
    await writeApplicationMarkdown('applications/legacy-slug.md', '# Legacy Co')
    expect(await readApplicationMarkdown('private/applications/legacy-slug.md')).toBe('# Legacy Co')
  })

  it('updateApplication patches fields without touching id/createdAt', async () => {
    const app = await addApplication(draftApplication())
    const updated = await updateApplication(app.id, { status: 'Applied' })
    expect(updated.status).toBe('Applied')
    expect(updated.id).toBe(app.id)
    expect(updated.createdAt).toBe(app.createdAt)
  })

  it('updateApplication throws for an unknown id', async () => {
    await expect(updateApplication('nope', { status: 'Applied' })).rejects.toThrow()
  })

  it('deleteApplication removes the row', async () => {
    const app = await addApplication(draftApplication())
    await deleteApplication(app.id)
    const apps = await getApplications()
    expect(apps.some((a) => a.id === app.id)).toBe(false)
  })
})

describe('interviews', () => {
  const draftInterview = (over: Partial<NewInterview> = {}): NewInterview => ({
    applicationId: 'APP-1',
    date: '2026-06-15',
    round: '1',
    format: 'Video call',
    contactName: '',
    contactRole: '',
    contactEmail: '',
    contactPhone: '',
    notes: '',
    outcome: '',
    ...over,
  })

  it('getInterviews with no filter returns all fixtures', async () => {
    const interviews = await getInterviews()
    expect(interviews.length).toBeGreaterThan(0)
  })

  it('getInterviews filters by applicationId', async () => {
    const interviews = await getInterviews('APP-1')
    expect(interviews.every((i) => i.applicationId === 'APP-1')).toBe(true)
  })

  it('addInterview / updateInterview / deleteInterview round-trip', async () => {
    const interview = await addInterview(draftInterview())
    expect(interview.id).toMatch(/^INT-/)

    const updated = await updateInterview(interview.id, { outcome: 'passed' })
    expect(updated.outcome).toBe('passed')

    await deleteInterview(interview.id)
    const remaining = await getInterviews(interview.applicationId)
    expect(remaining.some((i) => i.id === interview.id)).toBe(false)
  })
})

describe('generateAnswers', () => {
  it('returns one clearly-labelled sample answer per question, with no backend configured', async () => {
    const answers = await generateAnswers({
      jd: 'We need a PM.',
      voice: '',
      profile: EMPTY_PROFILE,
      cv: '',
      evidence: [],
      questions: [
        { text: 'What is your notice period?', fewShot: [] },
        { text: 'What is your desired salary?', fewShot: [] },
      ],
    })
    // One answer per question, in order. Each says plainly that nothing was
    // generated — the signed-out demo shows these to visitors, so they must
    // not read as this person's own words, and must not read as broken
    // either.
    expect(answers).toHaveLength(2)
    for (const answer of answers) expect(answer).toContain('no model was called')
  })
})

describe('memory stores', () => {
  it('getProfile / saveProfile round-trip', async () => {
    const profile = await getProfile()
    profile.fullName = 'Updated Name'
    await saveProfile(profile)
    expect((await getProfile()).fullName).toBe('Updated Name')
  })

  it('getEvidence / saveEvidence round-trip', async () => {
    const items = await getEvidence()
    const next = [
      ...items,
      { id: 'EVI-test', oneLine: emptyLocalizedText(), paragraph: emptyLocalizedText(), metrics: [], tags: [] },
    ]
    await saveEvidence(next)
    expect((await getEvidence()).some((i) => i.id === 'EVI-test')).toBe(true)
  })

  it('getQuestionBank / saveQuestionBank round-trip', async () => {
    const entries = await getQuestionBank()
    const next = [
      ...entries,
      {
        id: 'QST-test',
        key: 'test_key',
        question: 'A test question?',
        variants: ['A test question?'],
        answer: 'A test answer.',
        tags: [],
        updatedAt: new Date().toISOString(),
      },
    ]
    await saveQuestionBank(next)
    expect((await getQuestionBank()).some((q) => q.id === 'QST-test')).toBe(true)
  })

  it('getVoice / saveVoice round-trip', async () => {
    await saveVoice('# updated voice')
    expect(await getVoice()).toBe('# updated voice')
  })

  it('getCv / saveCv round-trip, scoped per language', async () => {
    await saveCv('it', 'cv italiana')
    expect(await getCv('it')).toBe('cv italiana')
    expect(await getCv('es')).not.toBe('cv italiana')
  })
})

describe('demo mode', () => {
  afterEach(() => {
    setDemoMode(false)
    __resetMockStore()
  })

  it('starts each visit from a clean sample, so one visitor never sees the last one\'s edits', async () => {
    const before = (await getApplications()).length
    await addApplication(draftApplication({ company: 'Left Behind' }))
    expect((await getApplications()).length).toBe(before + 1)

    setDemoMode(true)

    const after = await getApplications()
    expect(after.length).toBe(before)
    expect(after.some((app) => app.company === 'Left Behind')).toBe(false)
  })

  it('leaves the fixtures alone when the mode does not actually change', async () => {
    setDemoMode(true)
    await addApplication(draftApplication({ company: 'Kept' }))
    setDemoMode(true)
    expect((await getApplications()).some((app) => app.company === 'Kept')).toBe(true)
  })
})
