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
import { MOCK_APPLICATIONS, MOCK_INTERVIEWS } from './mock'
import type {
  Application,
  ApplicationPatch,
  Interview,
  InterviewPatch,
  NewApplication,
  NewInterview,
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

const mock = {
  applications: clone(MOCK_APPLICATIONS),
  interviews: clone(MOCK_INTERVIEWS),
}

/** Resets the in-memory mock store — used by tests. */
export function __resetMockStore(): void {
  mock.applications = clone(MOCK_APPLICATIONS)
  mock.interviews = clone(MOCK_INTERVIEWS)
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
