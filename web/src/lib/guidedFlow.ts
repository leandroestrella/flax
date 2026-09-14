/**
 * Pure logic behind the guided application flow — six steps from a job
 * posting URL to a submitted (or saved-as-draft) application:
 *
 *  1. the posting URLs
 *  2. fetch the job description (backend adapters, see apps-script/jobFetch.js)
 *  3. review what was found → the application is saved as a Draft
 *  4. the application form's questions: found by the adapter, pasted as text,
 *     or read from screenshots — then answered (profile → question bank → AI)
 *  5. the application letter (`CoverLetterSection`)
 *  6. submitted? → Applied with today's date, or stays a Draft
 *
 * Every AI step works two ways from the same prompt: the built-in provider
 * (the `complete`/`generate` backend actions) or a prompt to copy into an
 * external assistant with its reply pasted back. The extraction steps build
 * their prompts here and parse replies of their own shape — sending them
 * through the one-answer-per-question `generate` contract is what used to
 * fail with "Model returned 15 answer(s), expected 1" on a form with 15
 * questions.
 *
 * Progress lives in `guided/<applicationId>.json` (see `GuidedState`), so a
 * draft left mid-flow reopens at the step where it stopped.
 */
import { extractJson } from './generateParse'
import { detectLanguage } from './language'
import { matchQuestion, slugifyKey, tokenize, topMatches } from './questionBank'
import { answerSalaryQuestion, isSalaryQuestion } from './salary'
import {
  CONTRACT_TYPES,
  CV_LANGUAGES,
  JOB_QUESTION_TYPES,
  WORK_MODES,
  type CvLanguage,
  type GeneratedPrompt,
  type JobPosting,
  type JobQuestion,
  type JobQuestionType,
  type Profile,
  type QuestionBankEntry,
} from '@/api/types'

/** Raised when a model's (or a pasted) reply can't be read as the expected shape. */
export class GuidedExtractionError extends Error {}

/** How a two-part prompt is shown for copying into an external assistant — the same join /generate uses. */
export function promptToText(prompt: GeneratedPrompt): string {
  return prompt.system ? `${prompt.system}\n\n---\n\n${prompt.user}` : prompt.user
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
}

function parseJsonReply(raw: string, what: string): unknown {
  const json = extractJson(String(raw ?? ''))
  if (!json) throw new GuidedExtractionError(`Could not find ${what} in the reply.`)
  try {
    return JSON.parse(json)
  } catch {
    throw new GuidedExtractionError('The reply is not valid JSON.')
  }
}

// ---------------------------------------------------------------------------
// Step 2: fetched postings
// ---------------------------------------------------------------------------

/** A short name for where a posting came from: the adapter, or the site's host for a generic page. */
export function sourceLabel(posting: Pick<JobPosting, 'source' | 'url'>): string {
  if (posting.source !== 'generic') return posting.source
  try {
    return new URL(posting.url).hostname.replace(/^www\./, '')
  } catch {
    return 'page'
  }
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Whether two descriptions are the same posting text — identical, one containing the other, or near-identical wording. */
export function sameDescription(a: string, b: string): boolean {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return false
  if (na === nb || na.includes(nb.slice(0, 400)) || nb.includes(na.slice(0, 400))) return true
  const ta = new Set(tokenize(a))
  const tb = new Set(tokenize(b))
  let shared = 0
  for (const token of ta) if (tb.has(token)) shared++
  return shared / Math.max(1, Math.min(ta.size, tb.size)) >= 0.9
}

export interface MergedPostings {
  /** The job description to work from — one copy of each distinct description. */
  jd: string
  found: JobPosting[]
  questions: JobQuestion[]
  /** true when any source's form has a cover-letter field, false when a source exposed its form without one, null when unknown. */
  hasCoverLetterField: boolean | null
}

/** Combines what every URL returned: descriptions deduplicated, form questions merged, cover-letter field known if any source knows. */
export function mergePostings(postings: JobPosting[]): MergedPostings {
  const found = postings.filter((p) => p.found)
  const distinct: JobPosting[] = []
  for (const posting of found) {
    if (!distinct.some((d) => sameDescription(d.description, posting.description))) distinct.push(posting)
  }
  const jd =
    distinct.length <= 1
      ? (distinct[0]?.description ?? '')
      : distinct.map((p) => `[${sourceLabel(p)}]\n${p.description}`).join('\n\n')
  const flags = found.map((p) => p.hasCoverLetterField)
  return {
    jd,
    found,
    questions: mergeQuestions([], found.flatMap((p) => p.questions)),
    hasCoverLetterField: flags.includes(true) ? true : flags.includes(false) ? false : null,
  }
}

/** Maps an employment-type wording ("Contractor*", "FULL_TIME", "Tempo indeterminato") onto the app's contract types. */
export function contractTypeFromEmployment(text: string): string {
  const v = text.toLowerCase()
  if (!v.trim()) return ''
  if (/contract|freelanc|temporary|temp\b|autonom|p\.?\s?iva|consult/.test(v)) return /freelanc|p\.?\s?iva|autonom/.test(v) ? 'Freelance' : 'Contract'
  if (/part[-_ ]?time|tiempo parcial|tempo parziale/.test(v)) return 'Part-time'
  if (/full[-_ ]?time|permanent|indeterminat|tiempo completo|tempo pieno/.test(v)) return 'Full-time'
  return ''
}

export type ConflictField = 'company' | 'role' | 'location' | 'workMode' | 'contractType'

export interface FieldConflict {
  field: ConflictField
  values: { value: string; sources: string[] }[]
}

function comparable(field: ConflictField, value: string): string {
  const v = value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  if (field === 'company') return v.replace(/\b(inc|ltd|llc|gmbh|srl|spa|s\.?l\.?|b\.?v\.?)\b|[^a-z0-9]/g, '')
  return v.replace(/[^a-z0-9]/g, '')
}

/** Fields the sources disagree on — each distinct value with the sources that gave it. Shown next to the field in review. */
export function detectConflicts(postings: JobPosting[]): FieldConflict[] {
  const found = postings.filter((p) => p.found)
  const read: Record<ConflictField, (p: JobPosting) => string> = {
    company: (p) => p.company,
    role: (p) => p.title,
    location: (p) => p.location,
    workMode: (p) => p.workMode,
    contractType: (p) => contractTypeFromEmployment(p.employmentType),
  }
  const conflicts: FieldConflict[] = []
  for (const field of Object.keys(read) as ConflictField[]) {
    const values: { key: string; value: string; sources: string[] }[] = []
    for (const posting of found) {
      const value = read[field](posting).trim()
      if (!value) continue
      const key = comparable(field, value)
      const existing = values.find((v) => v.key === key)
      if (existing) existing.sources.push(sourceLabel(posting))
      else values.push({ key, value, sources: [sourceLabel(posting)] })
    }
    if (values.length > 1) conflicts.push({ field, values: values.map(({ value, sources }) => ({ value, sources })) })
  }
  return conflicts
}

/**
 * Whether the fetched links look like two different jobs rather than two
 * views of the same one: their descriptions differ and so does the company
 * or the job title. Field conflicts alone (a listing location vs. the
 * description's) are normal for one job; this is the "wrong link pasted"
 * case, worth stopping on before anything is saved.
 */
export function looksLikeDifferentJobs(postings: JobPosting[]): boolean {
  const merged = mergePostings(postings)
  if (merged.found.length < 2) return false
  const distinctDescriptions = !merged.found.every((p) => sameDescription(p.description, merged.found[0].description))
  const conflicting = new Set(detectConflicts(postings).map((c) => c.field))
  return distinctDescriptions && (conflicting.has('company') || conflicting.has('role'))
}

// ---------------------------------------------------------------------------
// Step 3: application fields
// ---------------------------------------------------------------------------

export interface ExtractedJobFields {
  company: string
  role: string
  location: string
  workMode: string
  contractType: string
  language: string
  /** As the posting states it, or ''. */
  salary: string
  tags: string[]
  /** Contradictions the model noticed (e.g. a listing location the description contradicts). */
  notes: string[]
}

export const EMPTY_JOB_FIELDS: ExtractedJobFields = {
  company: '',
  role: '',
  location: '',
  workMode: '',
  contractType: '',
  language: '',
  salary: '',
  tags: [],
  notes: [],
}

/** What the fetched sources say directly, before any AI — the first source that has a value wins. */
export function fieldsFromPostings(postings: JobPosting[], jd: string): ExtractedJobFields {
  const found = postings.filter((p) => p.found)
  const first = (read: (p: JobPosting) => string) => found.map(read).find((v) => v.trim()) ?? ''
  return {
    ...EMPTY_JOB_FIELDS,
    company: first((p) => p.company),
    role: first((p) => p.title),
    location: first((p) => p.location),
    workMode: first((p) => p.workMode),
    contractType: first((p) => contractTypeFromEmployment(p.employmentType)),
    language: jd.trim() ? detectLanguage(jd) : '',
  }
}

const JSON_ONLY = 'Reply with a single JSON object only: no markdown code fences, no commentary.'

/** The prompt that turns a job description (plus whatever each source reported) into the application fields. */
export function buildJobFieldsPrompt(jd: string, postings: JobPosting[]): GeneratedPrompt {
  const sources = postings
    .filter((p) => p.found)
    .map((p) => {
      const facts = [
        p.title && `title "${p.title}"`,
        p.company && `company "${p.company}"`,
        p.location && `location "${p.location}"`,
        p.workMode && `work mode "${p.workMode}"`,
        p.employmentType && `employment type "${p.employmentType}"`,
      ].filter(Boolean)
      return `- ${sourceLabel(p)} (${p.url}): ${facts.join(', ') || 'no structured fields'}`
    })
  const parts = []
  if (sources.length) parts.push(`What each job listing reports:\n${sources.join('\n')}`)
  parts.push(`Job description:\n${jd.trim() || '(not provided)'}`)
  parts.push(
    [
      'Return a JSON object with exactly these keys:',
      '- "company": the hiring company\'s name',
      '- "role": the job title',
      '- "location": where the job is based, as the posting puts it (e.g. "Remote (Europe)", "Milan, Italy")',
      `- "workMode": one of ${JSON.stringify(WORK_MODES)}, or "" if unclear`,
      `- "contractType": one of ${JSON.stringify(CONTRACT_TYPES)}, or "" if unclear`,
      `- "language": the language the posting is written in, one of ${JSON.stringify(CV_LANGUAGES)}`,
      '- "salary": the salary or rate exactly as the posting states it, or "" if it does not say',
      '- "tags": 3 to 6 short lowercase keywords for the role\'s domain and skills',
      '- "notes": short notes on anything the listings and the description contradict each other on (for example a listing location that differs from what the description says), or [] if nothing does',
      'Use "" for anything the text does not state. Do not invent.',
    ].join('\n'),
  )
  return { system: `You extract structured data from job postings. ${JSON_ONLY}`, user: parts.join('\n\n') }
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(asString).filter(Boolean)
}

/** Reads a model's (or a pasted) reply into the application fields, tolerating fences and prose. */
export function parseExtractedJobFields(raw: string): ExtractedJobFields {
  const record = asRecord(parseJsonReply(raw, 'a JSON object'))
  if (!record) throw new GuidedExtractionError('Expected a JSON object of fields, got something else.')
  const workMode = asString(record.workMode)
  const contractType = asString(record.contractType)
  const language = asString(record.language).toLowerCase()
  return {
    company: asString(record.company),
    role: asString(record.role),
    location: asString(record.location),
    // A value outside the known set is dropped rather than stored as free text —
    // same reasoning as the create/edit dialog's own Select for these fields.
    workMode: (WORK_MODES as readonly string[]).includes(workMode) ? workMode : '',
    contractType: (CONTRACT_TYPES as readonly string[]).includes(contractType) ? contractType : '',
    language: (CV_LANGUAGES as readonly string[]).includes(language) ? language : '',
    salary: asString(record.salary),
    tags: stringList(record.tags).map((t) => t.toLowerCase()),
    notes: stringList(record.notes),
  }
}

// ---------------------------------------------------------------------------
// Step 4: questions
// ---------------------------------------------------------------------------

/** The prompt that reads application-form questions out of pasted text and/or attached screenshots. */
export function buildQuestionsExtractionPrompt(text: string, imageCount: number): GeneratedPrompt {
  const parts = []
  if (imageCount > 0) {
    parts.push(
      imageCount === 1
        ? 'The application form is shown in the attached screenshot.'
        : `The application form is shown in the ${imageCount} attached screenshots, in order.`,
    )
  }
  if (text.trim()) parts.push(`Application form text:\n${text.trim()}`)
  parts.push(
    [
      'Extract every question the candidate has to answer, in the order they appear, however many there are.',
      'Skip contact and identity fields (name, email, phone, address, LinkedIn or website URL) and file uploads (CV, resume, cover letter).',
      `Return {"questions": [{"question": "...", "type": "...", "options": [], "answer": ""}]} with one entry per question, where "type" is one of ${JSON.stringify(JOB_QUESTION_TYPES)}, "options" lists the choices of a choice/multi question ([] otherwise), and "answer" is the answer already filled in on the form, or "".`,
    ].join('\n'),
  )
  return { system: `You extract questions from job application forms. ${JSON_ONLY}`, user: parts.join('\n\n') }
}

export interface ExtractedQuestion extends JobQuestion {
  answer: string
}

function questionType(value: unknown, options: string[]): JobQuestionType {
  const type = asString(value).toLowerCase().replace(/[\s/-]+/g, '_')
  if ((JOB_QUESTION_TYPES as readonly string[]).includes(type)) return type as JobQuestionType
  if (type === 'yesno' || type === 'boolean') return 'yes_no'
  if (options.length === 2 && /^(yes|s[iíì])$/i.test(options[0]) && /^no$/i.test(options[1])) return 'yes_no'
  if (options.length > 0) return 'choice'
  return type === 'textarea' || type === 'paragraph' ? 'long' : 'short'
}

/** The question text of an item, whatever the model named the key ("question", "questionText", "label", "title"…). */
function questionTextOf(record: Record<string, unknown>): string {
  const direct = asString(record.question ?? record.text ?? record.label ?? record.title ?? record.prompt)
  if (direct) return direct
  const nested = asRecord(record.question)
  if (nested) return questionTextOf(nested)
  const key = Object.keys(record).find((k) => /question|text|label|title|prompt/i.test(k) && typeof record[k] === 'string')
  return key ? asString(record[key]) : ''
}

function toExtractedQuestion(item: unknown): ExtractedQuestion | null {
  if (typeof item === 'string') {
    const question = item.trim()
    return question ? { question, type: 'short', required: false, options: [], answer: '' } : null
  }
  const record = asRecord(item)
  if (!record) return null
  const question = questionTextOf(record)
  if (!question) return null
  const options = stringList(record.options)
  const type = questionType(record.type, options)
  return { question, type, required: record.required === true, options: type === 'yes_no' ? [] : options, answer: asString(record.answer) }
}

/**
 * Reads extracted questions out of a reply, whatever shape it came back in:
 * `{"questions": [...]}` (what's asked for), a bare array of objects or
 * strings, the older `{"question", "answer"}` list, or the one-string
 * `{"answers": ["[...]"]}` a /generate-shaped reply wraps it in.
 */
export function parseExtractedQuestions(raw: string): ExtractedQuestion[] {
  let parsed = parseJsonReply(raw, 'a JSON list of questions')
  const record = asRecord(parsed)
  if (record) {
    const listKey = Object.keys(record).find((k) => k !== 'answers' && Array.isArray(record[k]) && /question|item|field/i.test(k))
    if (Array.isArray(record.questions)) parsed = record.questions
    else if (listKey) parsed = record[listKey]
    else if (Array.isArray(record.answers)) {
      const answers = record.answers
      if (answers.length === 1 && typeof answers[0] === 'string' && /^\s*[[{]/.test(answers[0])) return parseExtractedQuestions(answers[0])
      parsed = answers
    } else {
      const single = toExtractedQuestion(record)
      if (single) return [single]
      throw new GuidedExtractionError('Expected a list of questions, got something else.')
    }
  }
  if (!Array.isArray(parsed)) throw new GuidedExtractionError('Expected a list of questions, got something else.')
  return mergeQuestions([], parsed.map(toExtractedQuestion).filter((q): q is ExtractedQuestion => q !== null))
}

function questionKey(question: string): string {
  return question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

/** Appends `added` to `existing`, skipping questions already in the list (same words, ignoring case and punctuation). */
export function mergeQuestions<T extends JobQuestion>(existing: T[], added: T[]): T[] {
  const out = [...existing]
  const seen = new Set(existing.map((q) => questionKey(q.question)))
  for (const q of added) {
    const key = questionKey(q.question)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(q)
  }
  return out
}

/** The answer shape a question's type asks for, sent to the model with the question. */
export function questionHint(q: Pick<JobQuestion, 'type' | 'options'>): string | undefined {
  switch (q.type) {
    case 'yes_no':
      return 'answer exactly "Yes" or "No"'
    case 'choice':
      return q.options.length ? `answer with exactly one of: ${q.options.join(' | ')}` : 'answer with one of the form\'s options'
    case 'multi':
      return q.options.length ? `answer with one or more of: ${q.options.join(' | ')}` : undefined
    case 'number':
      return 'answer with a number only'
    case 'date':
      return 'answer with a date as YYYY-MM-DD'
    case 'short':
      return 'a short answer, one line'
    default:
      return undefined
  }
}

export type AnswerSource = 'form' | 'profile' | 'bank' | 'ai'

/** How an answer is saved to the question bank: as a new entry, as another phrasing of the closest existing one, or not at all. */
export type BankMode = 'new' | 'phrasing' | 'skip'

export interface GuidedAnswer extends JobQuestion {
  answer: string
  source: AnswerSource
  /** Why the answer is what it is (e.g. which salary range), shown in review. */
  note: string
  /** The bank entry the answer came from (source 'bank'). */
  matchId: string
  /** The closest bank entry, the target of the "phrasing" save. */
  closestId: string
  closestKey: string
  bankMode: BankMode
  salary: boolean
}

export interface AnswerContext {
  bank: QuestionBankEntry[]
  profile: Profile
  job: { role: string; contractType: string }
  lang: CvLanguage
}

/**
 * Decides where each question's answer comes from, in order: what the form
 * already had filled in; the profile for salary questions (never the bank —
 * see lib/salary.ts); a question-bank match; otherwise it's left for the AI.
 */
export function planAnswers(questions: (JobQuestion & { answer?: string })[], ctx: AnswerContext): GuidedAnswer[] {
  return questions.map((q) => {
    const closest = topMatches(ctx.bank, q.question, 1)[0]
    const base: GuidedAnswer = {
      question: q.question,
      type: q.type,
      required: q.required,
      options: q.options,
      answer: '',
      source: 'ai',
      note: '',
      matchId: '',
      closestId: closest?.entry.id ?? '',
      closestKey: closest?.entry.key ?? '',
      bankMode: 'new',
      salary: isSalaryQuestion(q.question),
    }
    if (q.answer?.trim()) return { ...base, answer: q.answer.trim(), source: 'form' }
    if (base.salary) {
      const salary = answerSalaryQuestion(q.question, ctx.profile, ctx.job, ctx.lang)
      return { ...base, answer: salary.answer, source: 'profile', note: salary.note }
    }
    const match = matchQuestion(ctx.bank, q.question)
    if (match) return { ...base, answer: match.entry.answer, source: 'bank', matchId: match.entry.id, note: match.entry.key, bankMode: 'skip' }
    return base
  })
}

/** Indexes of the answers still waiting for the AI. */
export function answersForAi(answers: GuidedAnswer[]): number[] {
  return answers.flatMap((a, i) => (a.source === 'ai' && !a.answer.trim() ? [i] : []))
}

export type AnswerWarning = 'range' | 'yesNo' | 'choice' | 'empty'

/** A mismatch between what the question asks for and the answer given — shown in review, never blocking. */
export function answerWarning(a: Pick<GuidedAnswer, 'question' | 'type' | 'options' | 'answer' | 'required'>): AnswerWarning | null {
  const answer = a.answer.trim()
  if (!answer) return a.required ? 'empty' : null
  if (a.type === 'yes_no' && !/^(yes|no|s[iíì])(?=$|[\s.,;:!])/i.test(answer)) return 'yesNo'
  if (a.type === 'choice' && a.options.length && !a.options.some((o) => o.toLowerCase() === answer.toLowerCase())) return 'choice'
  if (/\brange\b|forchetta|rango/i.test(a.question) && (answer.match(/\d[\d.,]*/g) ?? []).length < 2) return 'range'
  return null
}

/**
 * The question bank after saving reviewed answers. An unchanged bank answer
 * changes nothing; an edited one updates its entry. Everything else follows
 * its `bankMode`: a new entry, or another phrasing of the closest entry
 * (which also takes the new answer). Salary answers are always their own
 * entry — history only, since they're never reused (see lib/salary.ts).
 */
export function applyAnswersToBank(
  bank: QuestionBankEntry[],
  answers: GuidedAnswer[],
  now: string,
  newId: (used: Set<string>) => string,
): QuestionBankEntry[] {
  let next = [...bank]
  for (const a of answers) {
    const answer = a.answer.trim()
    if (!answer) continue
    const addVariant = (entry: QuestionBankEntry): QuestionBankEntry => ({
      ...entry,
      variants: entry.variants.some((v) => v.toLowerCase() === a.question.toLowerCase()) ? entry.variants : [...entry.variants, a.question],
      answer,
      updatedAt: now,
    })

    if (a.source === 'bank' && a.matchId) {
      const entry = next.find((e) => e.id === a.matchId)
      if (entry && entry.answer !== answer) next = next.map((e) => (e.id === entry.id ? addVariant(e) : e))
      continue
    }
    if (a.bankMode === 'skip') continue
    if (a.bankMode === 'phrasing' && a.closestId && !a.salary) {
      next = next.map((e) => (e.id === a.closestId ? addVariant(e) : e))
      continue
    }
    if (next.some((e) => e.question.toLowerCase() === a.question.toLowerCase() && e.answer === answer)) continue
    next.push({
      id: newId(new Set(next.map((e) => e.id))),
      key: slugifyKey(a.question),
      question: a.question,
      variants: [a.question],
      answer,
      tags: a.salary ? ['salary'] : [],
      updatedAt: now,
    })
  }
  return next
}

// ---------------------------------------------------------------------------
// Step 5: letter
// ---------------------------------------------------------------------------

/** One line of what the job is — put above the job description in the letter prompt, so the draft knows it's (say) a contract role. */
export function jobHeaderLine(fields: { company: string; role: string; location: string; workMode: string; contractType: string }): string {
  return [fields.company, fields.role, fields.location, fields.workMode, fields.contractType].map((v) => v.trim()).filter(Boolean).join(' · ')
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export type GuidedStep = 1 | 2 | 3 | 4 | 5 | 6
export const GUIDED_STEP_COUNT = 6

/** What the flow keeps between visits, next to the application it created. */
export interface GuidedState {
  version: 1
  applicationId: string
  /** The step to reopen at: 4, 5 or 6 once the draft exists. */
  step: GuidedStep
  jd: string
  postings: JobPosting[]
  notes: string[]
  answers: GuidedAnswer[]
  questionsSkipped: boolean
  letterSkipped: boolean
  submitted: boolean
  updatedAt: string
}

export function guidedStatePath(applicationId: string): string {
  return `guided/${applicationId}.json`
}

export function newGuidedState(applicationId: string, now: string): GuidedState {
  return {
    version: 1,
    applicationId,
    step: 4,
    jd: '',
    postings: [],
    notes: [],
    answers: [],
    questionsSkipped: false,
    letterSkipped: false,
    submitted: false,
    updatedAt: now,
  }
}

/** Reads a stored state; null when there is none or it isn't one (a hand-edited or foreign file). */
export function parseGuidedState(content: string, applicationId: string): GuidedState | null {
  if (!content.trim()) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return null
  }
  const record = asRecord(parsed)
  if (!record || record.version !== 1) return null
  const base = newGuidedState(applicationId, asString(record.updatedAt))
  return {
    ...base,
    step: typeof record.step === 'number' ? (Math.min(6, Math.max(1, Math.round(record.step))) as GuidedStep) : base.step,
    jd: asString(record.jd),
    postings: Array.isArray(record.postings) ? (record.postings as JobPosting[]) : [],
    notes: stringList(record.notes),
    answers: Array.isArray(record.answers) ? (record.answers as GuidedAnswer[]) : [],
    questionsSkipped: record.questionsSkipped === true,
    letterSkipped: record.letterSkipped === true,
    submitted: record.submitted === true,
  }
}

/**
 * Where an existing draft reopens: the stored step (never before 3, since the
 * application exists), or step 3 — reviewing its details — when the draft
 * has no stored progress (created before this flow, or by hand).
 */
export function resumeStep(state: GuidedState | null): GuidedStep {
  if (!state) return 3
  return Math.max(3, state.step) as GuidedStep
}
