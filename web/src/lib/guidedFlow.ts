/**
 * Pure logic behind the guided application flow: two independent extraction
 * steps, each phrased as a single synthetic "question" sent through the
 * exact same `generateAnswers`/`buildPrompt` plumbing as `/generate` and the
 * cover-letter AI draft (see `GuidedApplicationPage`) — no new backend
 * action, no new pay-per-token dependency, and the existing no-API-key
 * manual paste-back fallback comes along for free.
 *
 * Step 1 turns a pasted job posting into the core application fields. Step 2
 * turns pasted application-form text into the screening Q&A list a
 * `ScreeningQASection` stores. Both answers come back as a JSON string
 * nested inside the model's reply (or, in manual mode, possibly the bare
 * JSON pasted straight back) — `extractJson` handles either.
 */
import { extractJson } from './generateParse'
import { CONTRACT_TYPES, WORK_MODES, type ScreeningQuestion } from '@/api/types'

/** Raised when a model's (or a pasted) reply can't be read as the expected shape. */
export class GuidedExtractionError extends Error {}

export interface ExtractedJobFields {
  company: string
  role: string
  urlPrimary: string
  urlSecondary: string
  location: string
  workMode: string
  contractType: string
}

const EMPTY_JOB_FIELDS: ExtractedJobFields = {
  company: '',
  role: '',
  urlPrimary: '',
  urlSecondary: '',
  location: '',
  workMode: '',
  contractType: '',
}

/** The synthetic "question" for step 1 — extracting job-posting fields as JSON. */
export function buildJobPostingExtractionQuestion(): string {
  return (
    'This is a data-extraction task, not a request to draft an answer as the candidate. ' +
    'From the job posting given above as the job description, extract a single JSON object ' +
    'with exactly these keys: company, role, urlPrimary, urlSecondary, location, workMode, contractType. ' +
    `"workMode" must be one of ${JSON.stringify(WORK_MODES)} or "" if unclear. ` +
    `"contractType" must be one of ${JSON.stringify(CONTRACT_TYPES)} or "" if unclear. ` +
    'Use "" for any field not present in the text. Your answer must be that JSON object, ' +
    'as a string, with no markdown code fences and no commentary.'
  )
}

/** The synthetic "question" for step 2 — extracting screening Q&A pairs as JSON. */
export function buildScreeningExtractionQuestion(): string {
  return (
    'This is a data-extraction task, not a request to draft an answer as the candidate. ' +
    'From the application-form text given above as the job description, extract every screening or ' +
    'application question it contains, and its answer if one is given, as a JSON array of objects ' +
    'with exactly the keys "question" and "answer" ("answer": "" when the text gives no answer). ' +
    'Your answer must be that JSON array, as a string, with no markdown code fences and no commentary.'
  )
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** Reads a raw model/pasted reply, tolerating fences/prose, into a plain job-fields object. */
export function parseExtractedJobFields(raw: string): ExtractedJobFields {
  const json = extractJson(raw)
  if (!json) throw new GuidedExtractionError('Could not find a JSON object in the reply.')
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new GuidedExtractionError('The extracted text is not valid JSON.')
  }
  const record = asRecord(parsed)
  if (!record) throw new GuidedExtractionError('Expected a JSON object of fields, got something else.')

  const workMode = asString(record.workMode)
  const contractType = asString(record.contractType)
  return {
    ...EMPTY_JOB_FIELDS,
    company: asString(record.company),
    role: asString(record.role),
    urlPrimary: asString(record.urlPrimary),
    urlSecondary: asString(record.urlSecondary),
    location: asString(record.location),
    // A value outside the known set is dropped rather than stored free-text —
    // same reasoning as the create/edit dialog's own Select for these fields.
    workMode: (WORK_MODES as readonly string[]).includes(workMode) ? workMode : '',
    contractType: (CONTRACT_TYPES as readonly string[]).includes(contractType) ? contractType : '',
  }
}

/** Reads a raw model/pasted reply, tolerating fences/prose, into a screening Q&A list. */
export function parseExtractedScreeningQA(raw: string): ScreeningQuestion[] {
  const json = extractJson(raw)
  if (!json) throw new GuidedExtractionError('Could not find a JSON array in the reply.')
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    throw new GuidedExtractionError('The extracted text is not valid JSON.')
  }
  if (!Array.isArray(parsed)) throw new GuidedExtractionError('Expected a JSON array of questions, got something else.')

  return parsed
    .map((item) => {
      const record = asRecord(item)
      if (!record) return null
      const question = asString(record.question)
      if (!question) return null
      return { question, answer: asString(record.answer) }
    })
    .filter((item): item is ScreeningQuestion => item !== null)
}
