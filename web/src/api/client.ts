/**
 * Typed API client for the Flax backend.
 *
 * Two modes:
 *  - **backend mode** (a `VITE_API_URL` is configured): reads via GET, writes
 *    via POST to the Apps Script web app. Every call — reads included, unlike
 *    a public catalog — carries the signed-in user's Google ID token, since
 *    an application pipeline holds salary expectations, phone numbers and
 *    cover-letter text (see `apps-script/Code.js`'s `requireUser_`).
 *  - **mock mode** (no backend): serves and mutates an in-memory copy of the
 *    fixtures so the whole UI works offline. Mutations persist for the
 *    session; `fetchMe` reports a fake signed-in identity.
 */
import { config, hasBackend } from '@/config'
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

/** Shape of every backend JSON response. */
type ApiEnvelope<T> = ({ ok: true } & T) | { ok: false; error: string }

/** Raised when the backend returns `{ ok: false }` or the request fails. */
export class ApiError extends Error {}

/** Supplies the current signed-in ID token; wired up by AuthProvider. */
let getIdToken: () => string | null = () => null

/** Registers the provider used to obtain the ID token for reads and writes. */
export function setIdTokenProvider(provider: () => string | null): void {
  getIdToken = provider
}

// ---------------------------------------------------------------------------
// Demo mode
// ---------------------------------------------------------------------------

let demoMode = false

/**
 * Turns the sample-data demo on or off. On means every read *and* write is
 * answered from the in-memory fixtures instead of the network, even though a
 * real backend is configured — so a signed-out visitor gets a working app
 * without any request for real data ever leaving the browser. That matters
 * more here than in a public catalogue: these rows carry salary expectations,
 * phone numbers and contact details, which is why reads are gated at all.
 *
 * Entering resets the fixtures, so each visit starts from the same clean
 * sample rather than inheriting the last visitor's edits.
 */
export function setDemoMode(on: boolean): void {
  if (demoMode === on) return
  demoMode = on
  if (on) __resetMockStore()
}

/** True when this call must be answered from the fixtures rather than the network. */
function servingMock(): boolean {
  return !hasBackend || demoMode
}

/** The caller's identity + allowlist status, as reported by the backend. */
export interface Me {
  authorized: boolean
  email: string
  owner: string
  reason: string
}

/**
 * Reports the signed-in caller's authorization status. With no backend there
 * is no real sign-in, so this reports a fake authorized identity instead.
 *
 * That canned "authorized" is a trap in demo mode: calling this while the
 * demo is on would answer from the fixtures and admit anyone. `AuthProvider`
 * leaves the demo *before* asking who the caller is, for exactly that reason.
 */
export async function fetchMe(): Promise<Me> {
  if (servingMock()) return { authorized: true, email: 'dev@local', owner: 'leandro', reason: '' }
  return post<Me>({ action: 'me' })
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/** Fetches every application. */
export async function getApplications(): Promise<Application[]> {
  if (servingMock()) return clone(mock.applications)
  const data = await get<{ applications: Application[] }>('applications')
  return data.applications
}

/**
 * Creates an application; the backend assigns its immutable id and `created_at`.
 * Also generates its markdown file and stamps `mdPath` — the only place a
 * file is written automatically. After creation the file is only ever
 * rewritten by an explicit "regenerate" (see `ApplicationDetailPage`), never
 * on a routine edit, since a hand-authored file (the 331 migrated
 * applications' cover letters and interview notes) has no other copy.
 */
export async function addApplication(input: NewApplication): Promise<Application> {
  const created = servingMock()
    ? mockAddApplication(input)
    : (await post<{ application: Application }>({ action: 'addApplication', application: input })).application
  const path = applicationMarkdownPath(created.id)
  await writeApplicationMarkdown(path, buildApplicationMarkdown(created, []))
  return updateApplication(created.id, { mdPath: path })
}

/** Applies a partial patch to an existing application. */
export async function updateApplication(id: string, patch: ApplicationPatch): Promise<Application> {
  if (servingMock()) return mockPatchApplication(id, patch)
  const data = await post<{ application: Application }>({ action: 'updateApplication', id, patch })
  return data.application
}

/** Deletes an application outright — the sheet row is the source of truth for existence. */
export async function deleteApplication(id: string): Promise<void> {
  if (servingMock()) return mockDeleteApplication(id)
  await post<Record<string, never>>({ action: 'deleteApplication', id })
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/** Fetches interviews, optionally scoped to one application. */
export async function getInterviews(applicationId?: string): Promise<Interview[]> {
  if (servingMock()) {
    const all = clone(mock.interviews)
    return applicationId ? all.filter((i) => i.applicationId === applicationId) : all
  }
  const data = applicationId
    ? await get<{ interviews: Interview[] }>('interviews', { applicationId })
    : await get<{ interviews: Interview[] }>('interviews')
  return data.interviews
}

/** Creates an interview under an application. */
export async function addInterview(input: NewInterview): Promise<Interview> {
  if (servingMock()) return mockAddInterview(input)
  const data = await post<{ interview: Interview }>({ action: 'addInterview', interview: input })
  return data.interview
}

/** Applies a partial patch to an existing interview. */
export async function updateInterview(id: string, patch: InterviewPatch): Promise<Interview> {
  if (servingMock()) return mockPatchInterview(id, patch)
  const data = await post<{ interview: Interview }>({ action: 'updateInterview', id, patch })
  return data.interview
}

/** Deletes an interview outright. */
export async function deleteInterview(id: string): Promise<void> {
  if (servingMock()) return mockDeleteInterview(id)
  await post<Record<string, never>>({ action: 'deleteInterview', id })
}

// ---------------------------------------------------------------------------
// Activity (changelog) — see apps-script/Code.js's logActivity_
// ---------------------------------------------------------------------------

/** Fetches the changelog, newest first — creation/status-change/deletion events for applications and interviews. */
export async function getActivity(): Promise<ActivityEntry[]> {
  if (servingMock()) return clone(mock.activity)
  const data = await get<{ activity: ActivityEntry[] }>('activity')
  return data.activity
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
  if (servingMock()) {
    mock.files[path] = `<pdf, ${bytes.length} bytes>`
    return
  }
  await post<Record<string, never>>({ action: 'writeFile', path, content: bytesToBase64(bytes) })
}

/**
 * Deletes a cover letter for good: its editable body and its generated PDF,
 * both by path (see lib/coverLetter.ts). A file that was never created is
 * not an error — the file host ignores a delete of something already gone.
 */
export async function deleteCoverLetterFiles(bodyPath: string, pdfPath: string): Promise<void> {
  if (servingMock()) {
    delete mock.files[bodyPath]
    delete mock.files[pdfPath]
    return
  }
  await post<Record<string, never>>({ action: 'deleteFile', path: bodyPath })
  await post<Record<string, never>>({ action: 'deleteFile', path: pdfPath })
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
  if (servingMock()) return mock.files[path] ?? ''
  try {
    const data = await post<{ content: string }>({ action: 'readFile', path })
    return base64ToUtf8(data.content)
  } catch (err) {
    if (err instanceof ApiError && /not found/i.test(err.message)) return ''
    throw err
  }
}

/** Writes a text file to private storage, creating parent folders as needed. */
async function writeMemoryFile(path: string, content: string): Promise<void> {
  if (servingMock()) {
    mock.files[path] = content
    return
  }
  await post<Record<string, never>>({ action: 'writeFile', path, content: utf8ToBase64(content) })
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
 * regardless of question count (see apps-script/generate.js). Requires a
 * provider key server-side; throws a clear `ApiError` naming the free
 * options otherwise, rather than silently returning nothing.
 */
export async function generateAnswers(request: GenerateRequest): Promise<string[]> {
  if (servingMock()) return mockGenerateAnswers(request)
  const data = await post<{ answers: string[] }>({ action: 'generate', ...request })
  return data.answers
}

/**
 * Assembles the same prompt `generateAnswers` would send, but stops there —
 * no model is called, so this needs no API key, no provider account and
 * costs nothing. Manual mode shows the result to copy into whichever
 * assistant the user already has.
 */
export async function buildPrompt(request: GenerateRequest): Promise<GeneratedPrompt> {
  if (servingMock()) return mockBuildPrompt(request)
  const data = await post<{ prompt: GeneratedPrompt }>({ action: 'buildPrompt', ...request })
  return data.prompt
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
  if (servingMock()) return mockComplete(request)
  const data = await post<{ text: string }>({ action: 'complete', ...request })
  return data.text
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
// Job postings — see apps-script/jobFetch.js
// ---------------------------------------------------------------------------

/** Fetches each job posting URL through the backend's adapters; a URL that can't be read comes back `found: false` with a reason. */
export async function fetchJobPostings(urls: string[]): Promise<JobPosting[]> {
  if (servingMock()) {
    await new Promise((resolve) => setTimeout(resolve, 400))
    return urls.map(mockJobPosting)
  }
  const data = await post<{ postings: JobPosting[] }>({ action: 'fetchJobPostings', urls })
  return data.postings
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
// HTTP transport (backend mode)
// ---------------------------------------------------------------------------

/**
 * Generous on purpose. Apps Script serialises a user's executions, so several
 * reads queue rather than overlap, and /generate needs every store before it
 * can start; a blocking model call on top of that runs 20 to 40 seconds by
 * itself. 45s left both close enough to the edge that an imported question
 * bank of a few hundred KB tipped them over.
 */
const FETCH_TIMEOUT_MS = 120_000

async function get<T>(action: string, params?: Record<string, string>): Promise<T> {
  // Reads are gated the same as writes (see apps-script/Code.js) — GET has no
  // body, so the token rides along as a query param instead.
  const token = getIdToken()
  const query = new URLSearchParams({ action, ...params })
  if (token) query.set('idToken', token)
  try {
    const res = await fetch(`${config.apiUrl}?${query.toString()}`, {
      method: 'GET',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    return unwrap<T>(await res.json())
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(`Network error contacting the backend: ${String(err)}`)
  }
}

async function post<T>(body: Record<string, unknown>): Promise<T> {
  const token = getIdToken()
  const payload = token ? { ...body, idToken: token } : body
  try {
    // text/plain avoids a CORS preflight, which Apps Script web apps can't answer.
    const res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    return unwrap<T>(await res.json())
  } catch (err) {
    if (err instanceof ApiError) throw err
    throw new ApiError(`Network error contacting the backend: ${String(err)}`)
  }
}

function unwrap<T>(envelope: ApiEnvelope<T>): T {
  if (!envelope.ok) throw new ApiError(envelope.error)
  return envelope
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

/** Mirrors logActivity_ in apps-script/Code.js — mock mode logs the same events production does. */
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
 * Same auto-stamp `updateApplication_` does server-side (apps-script/Code.js):
 * a patch that moves status into a terminal one gets today's date for free
 * unless the app already has one or the patch sets it itself.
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
