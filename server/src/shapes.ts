/**
 * The rows as the SPA's pages use them: an empty text or list where the
 * database holds nothing, so that no page has to ask twice. Imported by the
 * web app; nothing here may need a server.
 */
import { schema, type ApplicationRow, type InterviewRow } from './schema.ts'

type Filled<Row, Lists extends keyof Row> = {
  [K in keyof Row]-?: K extends Lists ? NonNullable<Row[K]> : string
}

const APPLICATION = Object.keys(schema.tables.applications.columns) as (keyof ApplicationFields)[]
const INTERVIEW = Object.keys(schema.tables.interviews.columns) as (keyof InterviewFields)[]
const LISTS = new Set<string>(['pdfPaths', 'tags', 'screeningQA'])

type ApplicationFields = Omit<ApplicationRow, 'id' | 'rev' | 'updatedAt'>
type InterviewFields = Omit<InterviewRow, 'id' | 'rev' | 'updatedAt'>

const filled = (row: Record<string, unknown>, fields: string[]) =>
  Object.fromEntries([['id', row.id], ...fields.map((field) => [field, row[field] ?? (LISTS.has(field) ? [] : '')])])

export const toApplication = (row: ApplicationRow) =>
  filled(row, APPLICATION) as { id: string } & Filled<ApplicationFields, 'pdfPaths' | 'tags' | 'screeningQA'>

export const toInterview = (row: InterviewRow) => filled(row, INTERVIEW) as { id: string } & Filled<InterviewFields, never>
