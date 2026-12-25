/**
 * Flax's data model on pomuku: one table per tab of the applications
 * spreadsheet, and the `Users` tab as the allowlist.
 *
 * The database's tables, the REST routes, the history log's fields and how
 * each sheet column is read and written are derived from this file. Columns
 * are matched by HEADER NAME, never by position — the header text here is the
 * contract with the spreadsheet (see docs/sheet-setup.md).
 *
 * Nothing here touches a database or a server, so the SPA can import it.
 */
import { date, defineSchema, json, list, table, text, type RowOf } from '@lndrstrll/pomuku-server/schema'

/** The flow, in order; the last three are terminal: nothing leaves them. */
export const STATUSES = ['Draft', 'Applied', 'Screening', 'Interviewing', 'Final / Offer', 'Rejected', 'Withdrawn', 'Ghosted'] as const
export type Status = (typeof STATUSES)[number]
export const TERMINAL_STATUSES: readonly Status[] = ['Rejected', 'Withdrawn', 'Ghosted']

export interface QuestionAnswer { question: string; answer: string }

const questionsAnswered = (value: unknown) =>
  Array.isArray(value) && value.every((pair) => pair && typeof pair === 'object' && typeof pair.question === 'string' && typeof pair.answer === 'string')
    ? null
    : 'must be a list of { question, answer }'

/** `APP-` and the moment it was added, in base 36: short, and in the order they were added. */
const stamped = (prefix: string) => () => `${prefix}-${Date.now().toString(36)}`

const applications = table({
  tab: 'Applications',
  idHeader: 'id',
  columns: {
    // First, so that a change of status opens its entry in the history log (see activity.ts).
    status: text('status', { oneOf: STATUSES }),
    company: text('company', { required: true }),
    role: text('role', { required: true }),
    createdAt: text('created_at'),
    appliedAt: date('applied_at'),
    urlPrimary: text('url_primary'),
    urlSecondary: text('url_secondary'),
    // The application's language, which is also the CV it was made with.
    language: text('language'),
    location: text('location'),
    workMode: text('work_mode'),
    contractType: text('contract_type'),
    // Exactly as asked: a figure or a range with its unit. Older rows hold a bare number.
    salaryAsked: text('salary_asked'),
    salaryCurrency: text('salary_currency'),
    salaryPeriod: text('salary_period'),
    nextActionDate: date('next_action_date'),
    outcomeReason: text('outcome_reason'),
    outcomeAt: date('outcome_at'),
    // Where its files are on the file host; the files themselves are never kept here.
    mdPath: text('md_path'),
    pdfPaths: list('pdf_paths'),
    tags: list('tags'),
    screeningQA: json('screening_qa', { check: questionsAnswered }),
  },
  id: stamped('APP'),
  label: (row) => [row.company, row.role].filter(Boolean).join(' — '),
})

const interviews = table({
  tab: 'Interviews',
  idHeader: 'id',
  columns: {
    // First, so that a deleted interview's entry in the log still says whose it was (see activity.ts).
    applicationId: text('application_id', { required: true }),
    date: date('date'),
    round: text('round'),
    format: text('format'),
    contactName: text('contact_name'),
    contactRole: text('contact_role'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    notes: text('notes'),
    outcome: text('outcome'),
  },
  id: stamped('INT'),
  label: (row) => {
    const round = row.round ? `round ${row.round}` : 'interview'
    return row.contactName ? `${round} with ${row.contactName}` : round
  },
})

/** Nothing is public: an application pipeline holds salaries, phone numbers and letters. */
export const schema = defineSchema({
  tables: { applications, interviews },
  userHeaders: { name: 'Owner' },
})

export type ApplicationRow = RowOf<typeof applications>
export type InterviewRow = RowOf<typeof interviews>
