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
import {
  MOCK_APPLICATIONS,
  MOCK_EVIDENCE,
  MOCK_INTERVIEWS,
  MOCK_PROFILE,
  MOCK_QUESTIONS,
  MOCK_VOICE,
  MOCK_CVS,
} from './mock'
import {
  EMPTY_PROFILE,
  type Application,
  type ApplicationPatch,
  type CvLanguage,
  type EvidenceItem,
  type GeneratedPrompt,
  type GenerateRequest,
  type Interview,
  type InterviewPatch,
  type NewApplication,
  type NewInterview,
  type Profile,
  type QuestionBankEntry,
} from './types'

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

/** The caller's identity + allowlist status, as reported by the backend. */
export interface Me {
  authorized: boolean
  email: string
  owner: string
  reason: string
}

/**
 * Reports the signed-in caller's authorization status. In mock mode there is
 * no real sign-in, so this reports a fake authorized identity instead.
 */
export async function fetchMe(): Promise<Me> {
  if (!hasBackend) return { authorized: true, email: 'dev@local', owner: 'leandro', reason: '' }
  return post<Me>({ action: 'me' })
}

// ---------------------------------------------------------------------------
// Applications
// ---------------------------------------------------------------------------

/** Fetches every application. */
export async function getApplications(): Promise<Application[]> {
  if (!hasBackend) return clone(mock.applications)
  const data = await get<{ applications: Application[] }>('applications')
  return data.applications
}

/** Creates an application; the backend assigns its immutable id and `created_at`. */
export async function addApplication(input: NewApplication): Promise<Application> {
  if (!hasBackend) return mockAddApplication(input)
  const data = await post<{ application: Application }>({ action: 'addApplication', application: input })
  return data.application
}

/** Applies a partial patch to an existing application. */
export async function updateApplication(id: string, patch: ApplicationPatch): Promise<Application> {
  if (!hasBackend) return mockPatchApplication(id, patch)
  const data = await post<{ application: Application }>({ action: 'updateApplication', id, patch })
  return data.application
}

/** Deletes an application outright — the sheet row is the source of truth for existence. */
export async function deleteApplication(id: string): Promise<void> {
  if (!hasBackend) return mockDeleteApplication(id)
  await post<Record<string, never>>({ action: 'deleteApplication', id })
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

/** Fetches interviews, optionally scoped to one application. */
export async function getInterviews(applicationId?: string): Promise<Interview[]> {
  if (!hasBackend) {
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
  if (!hasBackend) return mockAddInterview(input)
  const data = await post<{ interview: Interview }>({ action: 'addInterview', interview: input })
  return data.interview
}

/** Applies a partial patch to an existing interview. */
export async function updateInterview(id: string, patch: InterviewPatch): Promise<Interview> {
  if (!hasBackend) return mockPatchInterview(id, patch)
  const data = await post<{ interview: Interview }>({ action: 'updateInterview', id, patch })
  return data.interview
}

/** Deletes an interview outright. */
export async function deleteInterview(id: string): Promise<void> {
  if (!hasBackend) return mockDeleteInterview(id)
  await post<Record<string, never>>({ action: 'deleteInterview', id })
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
  if (!hasBackend) return mock.files[path] ?? ''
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
  if (!hasBackend) {
    mock.files[path] = content
    return
  }
  await post<Record<string, never>>({ action: 'writeFile', path, content: utf8ToBase64(content) })
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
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
  if (!hasBackend) return mockGenerateAnswers(request)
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
  if (!hasBackend) return mockBuildPrompt(request)
  const data = await post<{ prompt: GeneratedPrompt }>({ action: 'buildPrompt', ...request })
  return data.prompt
}

/**
 * Mock mode has no backend to assemble the prompt, so it builds a
 * recognisable stand-in — enough to exercise the copy/paste flow offline,
 * clearly not the real prompt.
 */
function mockBuildPrompt(request: GenerateRequest): GeneratedPrompt {
  const questions = request.questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n')
  return {
    system: `[mock] system prompt\n\nVoice:\n${request.voice}\n\nProfile: ${JSON.stringify(request.profile)}`,
    user: `[mock] Job description:\n${request.jd}\n\nQuestions:\n${questions}\n\nRespond with {"answers": [...]} — exactly ${request.questions.length}.`,
  }
}

/**
 * Mock mode has no model to call, so it fabricates a placeholder answer per
 * question — clearly labeled `[mock]` so it's never mistaken for a real
 * generated answer — after the same artificial delay a real API round trip
 * would have, so the UI's loading state is exercised too.
 */
async function mockGenerateAnswers(request: GenerateRequest): Promise<string[]> {
  await new Promise((resolve) => setTimeout(resolve, 300))
  return request.questions.map((q) => `[mock] Answer to: ${q.text}`)
}

// ---------------------------------------------------------------------------
// HTTP transport (backend mode)
// ---------------------------------------------------------------------------

const FETCH_TIMEOUT_MS = 45_000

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
  files: initialMockFiles(),
}

/** Resets the in-memory mock store — used by tests. */
export function __resetMockStore(): void {
  mock.applications = clone(MOCK_APPLICATIONS)
  mock.interviews = clone(MOCK_INTERVIEWS)
  mock.files = initialMockFiles()
}

function mockAddApplication(input: NewApplication): Application {
  const used = new Set(mock.applications.map((a) => a.id))
  const app: Application = { ...input, id: generateId('APP', used), createdAt: new Date().toISOString() }
  mock.applications.push(app)
  return clone(app)
}

function mockPatchApplication(id: string, patch: ApplicationPatch): Application {
  const app = mock.applications.find((a) => a.id === id)
  if (!app) throw new ApiError(`Application not found: ${id}`)
  Object.assign(app, patch)
  return clone(app)
}

function mockDeleteApplication(id: string): void {
  const index = mock.applications.findIndex((a) => a.id === id)
  if (index === -1) throw new ApiError(`Application not found: ${id}`)
  mock.applications.splice(index, 1)
}

function mockAddInterview(input: NewInterview): Interview {
  const used = new Set(mock.interviews.map((i) => i.id))
  const interview: Interview = { ...input, id: generateId('INT', used) }
  mock.interviews.push(interview)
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
  mock.interviews.splice(index, 1)
}

function clone<T>(value: T): T {
  return structuredClone(value)
}
