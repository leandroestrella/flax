/**
 * Data model for the Applications/Interviews sheets — see
 * docs/sheet-setup.md and apps-script/applications.js (the source of truth
 * for field names and defaults; this file mirrors it).
 */

export const APPLICATION_STATUSES = [
  'Draft',
  'Applied',
  'Screening',
  'Interviewing',
  'Final / Offer',
  'Rejected',
  'Withdrawn',
  'Ghosted',
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

/** Terminal states: nothing leaves them, and they're collapsed by default in the list view. */
export const TERMINAL_STATUSES: ApplicationStatus[] = ['Rejected', 'Withdrawn', 'Ghosted']

/**
 * The unit a salary is denominated in. `salaryAsked` itself is free text
 * ("$75,000–85,000 USD gross annual"); `salaryCurrency`/`salaryPeriod` are
 * derived from it on save (see `lib/salary.ts`) so the stats can still group
 * by them, and older rows that stored a bare number keep theirs.
 */
export const SALARY_PERIODS = ['Year', 'Month', 'Day', 'Hour'] as const

/** Fixed choices rather than free text, so the same arrangement is never spelled two different ways across applications. */
export const WORK_MODES = ['Remote', 'Hybrid', 'On-site', 'Other'] as const
export const CONTRACT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Freelance', 'Other'] as const

/** One screening question and, if known, the answer given for it — see `ScreeningQASection`. */
export interface ScreeningQuestion {
  question: string
  answer: string
}

export interface Application {
  id: string
  createdAt: string
  appliedAt: string
  status: ApplicationStatus
  company: string
  role: string
  urlPrimary: string
  urlSecondary: string
  language: string
  location: string
  workMode: string
  contractType: string
  /** Free text, exactly as asked — a figure or a range, with its unit. Older rows hold a bare number as text. */
  salaryAsked: string
  salaryCurrency: string
  salaryPeriod: string
  nextActionDate: string
  outcomeReason: string
  outcomeAt: string
  mdPath: string
  pdfPaths: string[]
  tags: string[]
  screeningQA: ScreeningQuestion[]
}

export type NewApplication = Omit<Application, 'id' | 'createdAt'>
export type ApplicationPatch = Partial<Omit<Application, 'id' | 'createdAt'>>

/**
 * Ghosting-suggestion and follow-up-nudge thresholds, in days, per status —
 * the one settings store that's app configuration rather than content about
 * you. See `lib/activity.ts` for which statuses are eligible for each and
 * the derived-activity-date logic these thresholds feed.
 */
export interface AppSettings {
  ghostingThresholdDays: Partial<Record<ApplicationStatus, number>>
  followUpThresholdDays: Partial<Record<ApplicationStatus, number>>
}

export interface Interview {
  id: string
  applicationId: string
  date: string
  round: string
  format: string
  contactName: string
  contactRole: string
  contactEmail: string
  contactPhone: string
  notes: string
  outcome: string
}

export type NewInterview = Omit<Interview, 'id'>
export type InterviewPatch = Partial<Omit<Interview, 'id' | 'applicationId'>>

// ---------------------------------------------------------------------------
// Activity (changelog) — see apps-script/Code.js's logActivity_
// ---------------------------------------------------------------------------

export type ActivityEntityType = 'application' | 'interview'
export type ActivityAction = 'created' | 'status_changed' | 'deleted'

/**
 * A changelog entry — creation, a status transition, or deletion, for an
 * application or an interview. Not a full field-level audit trail: plain
 * edits aren't logged. `label` is self-contained (still meaningful after the
 * entity itself is deleted); `parentId` is only set on an interview entry
 * (its application's id), letting the UI resolve company/role from its own
 * already-loaded applications list rather than the log duplicating them.
 */
export interface ActivityEntry {
  id: string
  timestamp: string
  entityType: ActivityEntityType
  entityId: string
  parentId: string
  action: ActivityAction
  label: string
  detail: string
}

// ---------------------------------------------------------------------------
// Memory stores — profile.json, evidence.json, voice.md, cv_*.md on cPanel,
// all under private/memory/. See docs/memory-stores.md.
// ---------------------------------------------------------------------------

export const CV_LANGUAGES = ['en', 'it', 'es'] as const
export type CvLanguage = (typeof CV_LANGUAGES)[number]

export interface ProfileLanguage {
  code: string
  level: string
}

export interface SalaryRange {
  currency: string
  seniority: string
  period: string
  min: number | null
  max: number | null
}

export interface ProfileLink {
  label: string
  url: string
}

/** Static facts, looked up directly with no model call (visa, notice period, etc). */
export interface Profile {
  fullName: string
  email: string
  phone: string
  location: string
  citizenships: string[]
  euWorkRights: boolean
  noticePeriod: string
  education: string[]
  certifications: string[]
  languages: ProfileLanguage[]
  salaryRanges: SalaryRange[]
  links: ProfileLink[]
}

export const EMPTY_PROFILE: Profile = {
  fullName: '',
  email: '',
  phone: '',
  location: '',
  citizenships: [],
  euWorkRights: false,
  noticePeriod: '',
  education: [],
  certifications: [],
  languages: [],
  salaryRanges: [],
  links: [],
}

/** English is canonical; `it`/`es` are optional frozen overrides — no override means the model translates at generation time. */
export interface LocalizedText {
  en: string
  it: string
  es: string
}

export function emptyLocalizedText(): LocalizedText {
  return { en: '', it: '', es: '' }
}

/** A proof point the generator picks two or three of, by tag match, to keep numbers consistent across applications. */
export interface EvidenceItem {
  id: string
  oneLine: LocalizedText
  paragraph: LocalizedText
  metrics: string[]
  tags: string[]
}

/**
 * A canonical question with every phrasing seen so far (any language) and
 * the answer to reuse — "What is your notice period?", "Qual è il tuo
 * preavviso?" and "When can you start?" all collapse to one entry keyed
 * `notice_period`. See `lib/questionBank.ts` for the fuzzy match and
 * docs/memory-stores.md.
 */
export interface QuestionBankEntry {
  id: string
  /** Human-readable slug, e.g. `notice_period` — auto-derived when a new entry is created, freely editable after. */
  key: string
  /** The phrasing shown as this entry's label — usually the first one seen. */
  question: string
  /** Every phrasing that has matched this entry, `question` included. */
  variants: string[]
  answer: string
  tags: string[]
  updatedAt: string
}

// ---------------------------------------------------------------------------
// AI answer generation — see apps-script/generate.js
// ---------------------------------------------------------------------------

/** A past Q&A pair shown to the model as a style/consistency reference (see `lib/questionBank.ts`'s `topMatches`). */
export interface FewShotExample {
  question: string
  answer: string
}

/** One question to answer, with the few-shot examples already picked for it client-side. */
export interface GenerateQuestion {
  text: string
  /** The answer shape the form expects, e.g. `answer exactly "Yes" or "No"` — see `lib/guidedFlow.ts`'s `questionHint`. */
  hint?: string
  fewShot: FewShotExample[]
}

/** The two halves of an assembled prompt, as returned by the `buildPrompt` action (manual mode — no model call, no key). */
export interface GeneratedPrompt {
  system: string
  user: string
}

/** Request body for the `generate` and `buildPrompt` backend actions — see apps-script/generate.js. */
export interface GenerateRequest {
  jd: string
  voice: string
  profile: Profile
  cv: string
  evidence: EvidenceItem[]
  questions: GenerateQuestion[]
}

/** An image sent alongside a prompt (a screenshot of an application form), base64 without the data: prefix. */
export interface PromptImage {
  mimeType: string
  data: string
}

/**
 * Request body for the `complete` backend action: one model call with a
 * prompt the client assembled itself, returning the raw text. `purpose` is
 * only read by mock mode, to answer with a plausible canned reply.
 */
export interface CompleteRequest {
  system: string
  user: string
  images?: PromptImage[]
  json?: boolean
  purpose?: 'jobFields' | 'questions'
}

// ---------------------------------------------------------------------------
// Job postings — see apps-script/jobFetch.js
// ---------------------------------------------------------------------------

export const JOB_QUESTION_TYPES = ['short', 'long', 'yes_no', 'choice', 'multi', 'date', 'number'] as const
export type JobQuestionType = (typeof JOB_QUESTION_TYPES)[number]

/** A question from an application form — found by an ATS adapter, or extracted from pasted text/screenshots. */
export interface JobQuestion {
  question: string
  type: JobQuestionType
  required: boolean
  options: string[]
}

/** One fetched job posting URL, as the `fetchJobPostings` action reports it. */
export interface JobPosting {
  url: string
  source: 'bamboohr' | 'greenhouse' | 'lever' | 'ashby' | 'linkedin' | 'generic'
  found: boolean
  error: string
  title: string
  company: string
  location: string
  workMode: string
  employmentType: string
  description: string
  questions: JobQuestion[]
  /** true/false when the source exposes its application form, null when unknown. */
  hasCoverLetterField: boolean | null
}
