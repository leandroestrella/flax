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

/** The unit `salaryAsked` is denominated in. */
export const SALARY_PERIODS = ['Year', 'Month', 'Day'] as const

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
  cvVariant: string
  location: string
  workMode: string
  contractType: string
  salaryAsked: number | null
  salaryCurrency: string
  salaryPeriod: string
  nextActionDate: string
  outcomeReason: string
  mdPath: string
  pdfPaths: string[]
  tags: string[]
}

export type NewApplication = Omit<Application, 'id' | 'createdAt'>
export type ApplicationPatch = Partial<Omit<Application, 'id' | 'createdAt'>>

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
