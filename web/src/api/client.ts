/**
 * Everything the pages read and save, over the backend in `../server`.
 *
 * Two ways it answers:
 *  - from the backend, for someone signed in. Every call needs a session,
 *    reads included: an application pipeline holds salary expectations, phone
 *    numbers and letters. None of it is kept on the device.
 *  - from the invented data in `mock.ts`, when no backend is configured or
 *    nobody is signed in: a visitor gets a working app, and no request for
 *    real data ever leaves the browser. Changes last until the page reloads.
 */
import { OutdatedDataError, type Row } from '@lndrstrll/pomuku-data'
import { auth, onVisitor, real } from '@/backend'
import i18n from '@/i18n'
import { toApplication, toInterview } from '../../../server/src/shapes'
import { generateId } from './ids'
import { applicationMarkdownPath, buildApplicationMarkdown, normalizeMdPath } from '@/lib/applicationMarkdown'
import {
  MOCK_APPLICATIONS,
  MOCK_EVIDENCE,
  MOCK_INTERVIEWS,
  MOCK_PROFILE,
  MOCK_QUESTIONS,
  MOCK_VOICE,
  MOCK_CVS,
  mockJobPosting,
} from './mock'
import {
  EMPTY_PROFILE,
  TERMINAL_STATUSES,
  type ActivityEntry,
  type Application,
  type ApplicationPatch,
  type AppSettings,
  type CompleteRequest,
  type CvLanguage,
  type EvidenceItem,
  type GeneratedPrompt,
  type GenerateRequest,
  type Interview,
  type InterviewPatch,
  type JobPosting,
  type NewApplication,
  type NewInterview,
  type Profile,
  type QuestionBankEntry,
} from './types'
import { defaultAppSettings, todayDateString } from '@/lib/activity'
import { guidedStatePath, parseGuidedState, type GuidedState } from '@/lib/guidedFlow'

// ---------------------------------------------------------------------------
// The backend
// ---------------------------------------------------------------------------

/** What the pages show when something couldn't be read or saved. */
export class ApiError extends Error {
  /** No name, so that a page printing the error shows the message alone. */
  override name = ''
}

/** A save refused because the row changed elsewhere since it was read; `latest` is how it stands now. */
export class OutdatedError extends ApiError {
  readonly latest: Application | Interview | null
  constructor(latest: Application | Interview | null) {
    super(i18n.t('data.outdated'))
    this.latest = latest
  }
}

/** The backend, or null when the fixtures answer. Asked on every call, so signing in or out needs no wiring here. */
const backend = () => (real && auth.getState().status !== 'anonymous' ? real : null)

/** A visitor always starts from the clean sample, never from what someone changed before them. */
onVisitor(() => __resetMockStore())

type ApplicationRow = Parameters<typeof toApplication>[0] & Row
type InterviewRow = Parameters<typeof toInterview>[0] & Row
type Tables = 'applications' | 'interviews'

const applicationsTable = real?.table<ApplicationRow>('applications', { scope: 'account' })
const interviewsTable = real?.table<InterviewRow>('interviews', { scope: 'account' })

/** The version of each row the pages are showing: sent with a save, so that it never overwrites one it hasn't seen. */
const revs = new Map<string, number>()
/** The last save of each row. The next one waits for it, and so carries the version it left. */
const saving = new Map<string, Promise<unknown>>()

const shownApplication = (row: ApplicationRow) => (revs.set(row.id, row.rev), toApplication(row) as Application)
const shownInterview = (row: InterviewRow) => (revs.set(row.id, row.rev), toInterview(row) as Interview)

/** Runs a call to the backend; what it refuses comes back as this module's own errors. */
async function call<T>(table: Tables | null, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (!(error instanceof OutdatedDataError)) throw new ApiError(error instanceof Error ? error.message : String(error), { cause: error })
    const shown = table === 'applications' ? shownApplication : shownInterview
    throw new OutdatedError(error.row ? shown(error.row as ApplicationRow & InterviewRow) : null)
  }
}

/** Runs a save of one row once the save before it is done. */
function inTurn<T>(id: string, save: () => Promise<T>): Promise<T> {
  const turn = (saving.get(id) ?? Promise.resolve()).then(save, save)
  const settled = turn.catch(() => undefined).then(() => {
    if (saving.get(id) === settled) saving.delete(id)
  })
  saving.set(id, settled)
  return turn
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/** Fetches every application. */
export async function getApplications(): Promise<Application[]> {
  if (!backend()) return clone(mock.applications)
  return (await call('applications', () => applicationsTable!.list())).map(shownApplication)
}

/**
 * Creates an application; the backend assigns its immutable id and `created_at`.
 * Also generates its markdown file and stamps `mdPath` — the only place a
 * file is written automatically. After creation the file is only ever
 * rewritten by an explicit "regenerate" (see `ApplicationDetailPage`), never
 * on a routine edit, since a hand-written file (the letters and interview
 * notes that came with older applications) has no other copy.
 */
export async function addApplication(input: NewApplication): Promise<Application> {
  const server = backend()
  const created = server
    ? shownApplication((await call('applications', () => server.request<{ row: ApplicationRow }>('POST', '/tracker', input))).row)
    : mockAddApplication(input)
  const path = applicationMarkdownPath(created.id)
  await writeApplicationMarkdown(path, buildApplicationMarkdown(created, []))
  return updateApplication(created.id, { mdPath: path })
}

/** Applies a partial patch to an existing application. */
export async function updateApplication(id: string, patch: ApplicationPatch): Promise<Application> {
  const server = backend()
  if (!server) return mockPatchApplication(id, patch)
  return inTurn(id, async () => {
    const { row } = await call('applications', () => server.request<{ row: ApplicationRow }>('PATCH', `/tracker/${encodeURIComponent(id)}`, { ...patch, rev: revs.get(id) }))
    return shownApplication(row)
  })
}

/** Deletes an application outright — the sheet row is the source of truth for existence. */
export async function deleteApplication(id: string): Promise<void> {
  if (!backend()) return mockDeleteApplication(id)
  await inTurn(id, () => call('applications', () => applicationsTable!.remove(id)))
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/** Fetches interviews, optionally scoped to one application. */
export async function getInterviews(applicationId?: string): Promise<Interview[]> {
  const all = backend() ? (await call('interviews', () => interviewsTable!.list())).map(shownInterview) : clone(mock.interviews)
  return applicationId ? all.filter((i) => i.applicationId === applicationId) : all
}

/** Creates an interview under an application. */
export async function addInterview(input: NewInterview): Promise<Interview> {
  if (!backend()) return mockAddInterview(input)
  return shownInterview(await call('interviews', () => interviewsTable!.create(input)))
}

/** Applies a partial patch to an existing interview. */
export async function updateInterview(id: string, patch: InterviewPatch): Promise<Interview> {
  if (!backend()) return mockPatchInterview(id, patch)
  return inTurn(id, async () => shownInterview(await call('interviews', () => interviewsTable!.update(id, patch, revs.get(id)))))
}

/** Deletes an interview outright. */
export async function deleteInterview(id: string): Promise<void> {
  if (!backend()) return mockDeleteInterview(id)
  await inTurn(id, () => call('interviews', () => interviewsTable!.remove(id)))
}

// ---------------------------------------------------------------------------
// Activity (changelog) — see server/src/activity.ts
// ---------------------------------------------------------------------------

/** Fetches the changelog, newest first — creation/status-change/deletion events for applications and interviews. */
export async function getActivity(): Promise<ActivityEntry[]> {
  const server = backend()
  if (!server) return clone(mock.activity)
  return (await call(null, () => server.read<{ activity: ActivityEntry[] }>('activity', '/activity', 'account'))).activity
}

// ---------------------------------------------------------------------------
// Application markdown (applications/<id>.md) — see lib/applicationMarkdown.ts
// ---------------------------------------------------------------------------

/** Reads an application's markdown file; `''` if it doesn't exist yet. */
export async function readApplicationMarkdown(path: string): Promise<string> {
  return readMemoryFile(normalizeMdPath(path))
}

/** Overwrites an application's markdown file in full. */
export async function writeApplicationMarkdown(path: string, content: string): Promise<void> {
  await writeMemoryFile(normalizeMdPath(path), content)
}

// ---------------------------------------------------------------------------
// Cover letters (cover-letters/<id>-<lang>.md, cover-letters/<id>-<lang>.pdf)
// — see lib/coverLetter.ts
// ---------------------------------------------------------------------------

/** Reads a cover letter's editable body; `''` if it doesn't exist yet. */
export async function readCoverLetterBody(path: string): Promise<string> {
  return readMemoryFile(path)
}

/** Overwrites a cover letter's editable body in full. */
export async function writeCoverLetterBody(path: string, content: string): Promise<void> {
  await writeMemoryFile(path, content)
}

/** Overwrites a cover letter's generated PDF in full. */
export async function writeCoverLetterPdf(path: string, bytes: Uint8Array): Promise<void> {
  const server = backend()
  if (!server) {
    mock.files[path] = `<pdf, ${bytes.length} bytes>`
    return
  }
  await call(null, () => server.request('POST', '/files/write', { path, content: bytesToBase64(bytes) }))
}

/**
 * Deletes a cover letter for good: its editable body and its generated PDF,
 * both by path (see lib/coverLetter.ts). A file that was never created is
 * not an error — the file host ignores a delete of something already gone.
 */
export async function deleteCoverLetterFiles(bodyPath: string, pdfPath: string): Promise<void> {
  const server = backend()
  if (!server) {
    delete mock.files[bodyPath]
    delete mock.files[pdfPath]
    return
  }
  for (const path of [bodyPath, pdfPath]) await call(null, () => server.request('POST', '/files/delete', { path }))
}

/** Fetches a language's cover-letter template; `''` if it's never been customized (callers fall back to `defaultCoverLetterTemplate`). */
export async function getCoverLetterTemplate(lang: CvLanguage): Promise<string> {
  return readMemoryFile(`${MEMORY_DIR}/cover_letter_template_${lang}.md`)
}

/** Overwrites a language's cover-letter template in full. */
export async function saveCoverLetterTemplate(lang: CvLanguage, content: string): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/cover_letter_template_${lang}.md`, content)
}

// ---------------------------------------------------------------------------
// Memory stores (profile.json, evidence.json, voice.md, cv_*.md)
// ---------------------------------------------------------------------------

const MEMORY_DIR = 'memory'

/** Fetches `profile.json`, or the empty shape if it hasn't been created yet. */
export async function getProfile(): Promise<Profile> {
  const content = await readMemoryFile(`${MEMORY_DIR}/profile.json`)
  return content ? { ...EMPTY_PROFILE, ...(JSON.parse(content) as Partial<Profile>) } : EMPTY_PROFILE
}

/** Overwrites `profile.json` in full. */
export async function saveProfile(profile: Profile): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/profile.json`, JSON.stringify(profile, null, 2))
}

/** Fetches `evidence.json`, or an empty list if it hasn't been created yet. */
export async function getEvidence(): Promise<EvidenceItem[]> {
  const content = await readMemoryFile(`${MEMORY_DIR}/evidence.json`)
  return content ? (JSON.parse(content) as EvidenceItem[]) : []
}

/** Overwrites `evidence.json` in full. */
export async function saveEvidence(items: EvidenceItem[]): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/evidence.json`, JSON.stringify(items, null, 2))
}

/** Fetches `questions.json`, the canonical Q&A bank, or an empty list if it hasn't been created yet. */
export async function getQuestionBank(): Promise<QuestionBankEntry[]> {
  const content = await readMemoryFile(`${MEMORY_DIR}/questions.json`)
  return content ? (JSON.parse(content) as QuestionBankEntry[]) : []
}

/** Overwrites `questions.json` in full. */
export async function saveQuestionBank(entries: QuestionBankEntry[]): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/questions.json`, JSON.stringify(entries, null, 2))
}

/** Fetches `voice.md`, injected verbatim as the generation system prompt. */
export async function getVoice(): Promise<string> {
  return readMemoryFile(`${MEMORY_DIR}/voice.md`)
}

/** Overwrites `voice.md`. */
export async function saveVoice(content: string): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/voice.md`, content)
}

/** Fetches `settings.json` (ghosting/follow-up thresholds), or the defaults if it hasn't been created yet. */
export async function getAppSettings(): Promise<AppSettings> {
  const content = await readMemoryFile(`${MEMORY_DIR}/settings.json`)
  const defaults = defaultAppSettings()
  if (!content) return defaults
  const parsed = JSON.parse(content) as Partial<AppSettings>
  return {
    ghostingThresholdDays: { ...defaults.ghostingThresholdDays, ...parsed.ghostingThresholdDays },
    followUpThresholdDays: { ...defaults.followUpThresholdDays, ...parsed.followUpThresholdDays },
  }
}

/** Overwrites `settings.json` in full. */
export async function saveAppSettings(settings: AppSettings): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/settings.json`, JSON.stringify(settings, null, 2))
}

/** Fetches `cv_<lang>.md`, a text extraction of that CV. */
export async function getCv(lang: CvLanguage): Promise<string> {
  return readMemoryFile(`${MEMORY_DIR}/cv_${lang}.md`)
}

/** Overwrites `cv_<lang>.md`. */
export async function saveCv(lang: CvLanguage, content: string): Promise<void> {
  await writeMemoryFile(`${MEMORY_DIR}/cv_${lang}.md`, content)
}

/** Reads a text file from private storage; `''` if it doesn't exist yet (first-ever save). */
async function readMemoryFile(path: string): Promise<string> {
  const server = backend()
  if (!server) return mock.files[path] ?? ''
  const missing = (error: unknown) => {
    if ((error as { status?: number }).status === 404) return { content: '' }
    throw error
  }
  return base64ToUtf8((await call(null, () => server.request<{ content: string }>('POST', '/files/read', { path }).catch(missing))).content)
}

/** Writes a text file to private storage, creating parent folders as needed. */
async function writeMemoryFile(path: string, content: string): Promise<void> {
  const server = backend()
  if (!server) {
    mock.files[path] = content
    return
  }
  await call(null, () => server.request('POST', '/files/write', { path, content: utf8ToBase64(content) }))
}

/** Base64-encodes arbitrary bytes — shared by text writes (utf8ToBase64) and binary writes (writeCoverLetterPdf). */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text))
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

// ---------------------------------------------------------------------------
// AI answer generation
// ---------------------------------------------------------------------------

/**
 * Answers every question in `request`, in order — one backend call
 * regardless of question count (see server/src/drafting.ts). Requires a
 * provider key server-side; throws a clear `ApiError` naming the free
 * options otherwise, rather than silently returning nothing.
 */
export async function generateAnswers(request: GenerateRequest): Promise<string[]> {
  const server = backend()
  if (!server) return mockGenerateAnswers(request)
  return (await call(null, () => server.request<{ answers: string[] }>('POST', '/drafting/answers', request))).answers
}

/**
 * Assembles the same prompt `generateAnswers` would send, but stops there —
 * no model is called, so this needs no API key, no provider account and
 * costs nothing. Manual mode shows the result to copy into whichever
 * assistant the user already has.
 */
export async function buildPrompt(request: GenerateRequest): Promise<GeneratedPrompt> {
  const server = backend()
  if (!server) return mockBuildPrompt(request)
  return (await call(null, () => server.request<{ prompt: GeneratedPrompt }>('POST', '/drafting/prompt', request))).prompt
}

/**
 * With no backend to assemble the prompt, this builds the same shape locally.
 * It carries the real voice, profile and questions, so the copy-into-your-own-
 * assistant route is genuinely usable offline and in the demo — the first line
 * says where it came from rather than leaving that to be guessed.
 */
function mockBuildPrompt(request: GenerateRequest): GeneratedPrompt {
  const questions = request.questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n')
  return {
    system: [
      '(assembled in the browser from the sample data — the backend builds the real one)',
      '',
      'Write job-application answers in this voice:',
      request.voice,
      '',
      'Facts you may rely on:',
      JSON.stringify(request.profile, null, 2),
    ].join('\n'),
    user: `Job description:\n${request.jd}\n\nQuestions:\n${questions}\n\nRespond with {"answers": [...]} — exactly ${request.questions.length}.`,
  }
}

/**
 * No model to call here, so the answer is canned. It says so, rather than
 * inventing prose that would read as this person's real words — and rather
 * than the old `[mock] Answer to: …`, which in the signed-out demo simply
 * read as broken.
 *
 * Reusing the attached few-shot answer was tempting and wrong: by the time a
 * question reaches this function the page has already established that it is
 * *not* in the question bank (matched ones are answered by lookup and never
 * sent), so the nearest example is a near-miss by construction — it produced
 * "Yes — EU citizen, no sponsorship needed." for "what is the strangest thing
 * you have ever debugged?".
 *
 * Keeps the artificial delay a real round trip would have, so the UI's
 * loading state is still exercised.
 */
async function mockGenerateAnswers(request: GenerateRequest): Promise<string[]> {
  await new Promise((resolve) => setTimeout(resolve, 300))
  return request.questions.map(
    () =>
      '(sample answer — no model was called. with a key configured, the generated answer appears here: written in your voice, drawn from your evidence, and consistent with how you have answered before.)',
  )
}

/**
 * One model call with a prompt the client assembled itself, returning the
 * raw text — for the guided flow's extraction steps, whose replies aren't
 * one string per question and may come from screenshots. Needs a provider
 * key server-side, same as `generateAnswers`.
 */
export async function completePrompt(request: CompleteRequest): Promise<string> {
  const server = backend()
  if (!server) return mockComplete(request)
  return (await call(null, () => server.request<{ text: string }>('POST', '/drafting/complete', request))).text
}

/**
 * Mock mode has no model, so the extraction steps get a reply of the right
 * shape: the sample posting's fields, or each line of the pasted form that
 * ends in a question mark (plus one invented question per screenshot).
 */
async function mockComplete(request: CompleteRequest): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 300))
  if (request.purpose === 'questions') {
    const section = request.user.split('Application form text:\n')[1]?.split('\n\nExtract every question')[0] ?? ''
    const fromText = section
      .split('\n')
      .map((line) => line.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim())
      .filter((line) => line.endsWith('?'))
    const fromImages = (request.images ?? []).map((_, i) => `(sample) question read from screenshot ${i + 1}?`)
    return JSON.stringify({
      questions: [...fromText, ...fromImages].map((question) => ({ question, type: 'short', options: [], answer: '' })),
    })
  }
  const sample = mockJobPosting('https://example.com')
  return JSON.stringify({
    company: sample.company,
    role: sample.title,
    location: 'Lisbon, Portugal (hybrid)',
    workMode: 'Hybrid',
    contractType: 'Full-time',
    language: 'en',
    salary: '',
    tags: ['product management', 'logistics', 'routing', 'b2b saas'],
    notes: ['(sample) the listing says Lisbon, the description also allows remote within Portugal'],
  })
}

// ---------------------------------------------------------------------------
// Job postings — see server/src/postings.ts
// ---------------------------------------------------------------------------

/** Fetches each job posting URL through the backend's readers; a URL that can't be read comes back `found: false` with a reason. */
export async function fetchJobPostings(urls: string[]): Promise<JobPosting[]> {
  const server = backend()
  if (!server) {
    await new Promise((resolve) => setTimeout(resolve, 400))
    return urls.map(mockJobPosting)
  }
  return (await call(null, () => server.request<{ postings: JobPosting[] }>('POST', '/postings', { urls }))).postings
}

// ---------------------------------------------------------------------------
// Guided application progress (guided/<id>.json) — see lib/guidedFlow.ts
// ---------------------------------------------------------------------------

/** The guided flow's stored progress for an application, or null when it has none. */
export async function getGuidedState(applicationId: string): Promise<GuidedState | null> {
  return parseGuidedState(await readMemoryFile(guidedStatePath(applicationId)), applicationId)
}

/** Overwrites an application's guided-flow progress. */
export async function saveGuidedState(state: GuidedState): Promise<void> {
  await writeMemoryFile(guidedStatePath(state.applicationId), JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2))
}

// ---------------------------------------------------------------------------
// Mock store (offline mode)
// ---------------------------------------------------------------------------

function initialMockFiles(): Record<string, string> {
  return {
    'memory/profile.json': JSON.stringify(MOCK_PROFILE, null, 2),
    'memory/evidence.json': JSON.stringify(MOCK_EVIDENCE, null, 2),
    'memory/questions.json': JSON.stringify(MOCK_QUESTIONS, null, 2),
    'memory/voice.md': MOCK_VOICE,
    'memory/cv_en.md': MOCK_CVS.en,
    'memory/cv_it.md': MOCK_CVS.it,
    'memory/cv_es.md': MOCK_CVS.es,
  }
}

const mock = {
  applications: clone(MOCK_APPLICATIONS),
  interviews: clone(MOCK_INTERVIEWS),
  activity: [] as ActivityEntry[],
  files: initialMockFiles(),
}

/** Resets the in-memory mock store — used by tests, and on entering the demo. */
export function __resetMockStore(): void {
  mock.applications = clone(MOCK_APPLICATIONS)
  mock.interviews = clone(MOCK_INTERVIEWS)
  mock.activity = []
  mock.files = initialMockFiles()
}

function applicationActivityLabel(app: Pick<Application, 'company' | 'role'>): string {
  return [app.company, app.role].filter(Boolean).join(' — ')
}

function interviewActivityLabel(interview: Pick<Interview, 'round' | 'contactName'>): string {
  const round = interview.round ? `round ${interview.round}` : 'interview'
  return interview.contactName ? `${round} with ${interview.contactName}` : round
}

/** The sample data keeps the same changelog the backend's history gives (see server/src/activity.ts). */
function mockLogActivity(
  entityType: ActivityEntry['entityType'],
  entityId: string,
  parentId: string,
  action: ActivityEntry['action'],
  label: string,
  detail: string,
): void {
  const used = new Set(mock.activity.map((a) => a.id))
  mock.activity.unshift({
    id: generateId('ACT', used),
    timestamp: new Date().toISOString(),
    entityType,
    entityId,
    parentId,
    action,
    label,
    detail,
  })
}

function mockAddApplication(input: NewApplication): Application {
  const used = new Set(mock.applications.map((a) => a.id))
  const app: Application = { ...input, id: generateId('APP', used), createdAt: new Date().toISOString() }
  if (TERMINAL_STATUSES.includes(app.status) && !app.outcomeAt) app.outcomeAt = todayDateString()
  mock.applications.push(app)
  mockLogActivity('application', app.id, '', 'created', applicationActivityLabel(app), '')
  return clone(app)
}

/**
 * Stamps the day an application ends, as the backend does: a patch that moves
 * it to a terminal status gets today's date, unless it already has one or the
 * patch sets it itself.
 */
function mockPatchApplication(id: string, patch: ApplicationPatch): Application {
  const app = mock.applications.find((a) => a.id === id)
  if (!app) throw new ApiError(`Application not found: ${id}`)
  const previousStatus = app.status
  const statusChanged = patch.status !== undefined && patch.status !== previousStatus
  if (statusChanged && TERMINAL_STATUSES.includes(patch.status!) && !app.outcomeAt && !patch.outcomeAt) {
    patch = { ...patch, outcomeAt: todayDateString() }
  }
  Object.assign(app, patch)
  if (statusChanged) {
    mockLogActivity('application', app.id, '', 'status_changed', applicationActivityLabel(app), `${previousStatus} → ${app.status}`)
  }
  return clone(app)
}

function mockDeleteApplication(id: string): void {
  const index = mock.applications.findIndex((a) => a.id === id)
  if (index === -1) throw new ApiError(`Application not found: ${id}`)
  const [app] = mock.applications.splice(index, 1)
  mockLogActivity('application', id, '', 'deleted', applicationActivityLabel(app), '')
}

function mockAddInterview(input: NewInterview): Interview {
  const used = new Set(mock.interviews.map((i) => i.id))
  const interview: Interview = { ...input, id: generateId('INT', used) }
  mock.interviews.push(interview)
  mockLogActivity('interview', interview.id, interview.applicationId, 'created', interviewActivityLabel(interview), '')
  return clone(interview)
}

function mockPatchInterview(id: string, patch: InterviewPatch): Interview {
  const interview = mock.interviews.find((i) => i.id === id)
  if (!interview) throw new ApiError(`Interview not found: ${id}`)
  Object.assign(interview, patch)
  return clone(interview)
}

function mockDeleteInterview(id: string): void {
  const index = mock.interviews.findIndex((i) => i.id === id)
  if (index === -1) throw new ApiError(`Interview not found: ${id}`)
  const [interview] = mock.interviews.splice(index, 1)
  mockLogActivity('interview', id, interview.applicationId, 'deleted', interviewActivityLabel(interview), '')
}

function clone<T>(value: T): T {
  return structuredClone(value)
}
