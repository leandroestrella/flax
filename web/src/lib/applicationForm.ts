/**
 * The mapping between an application record and the create/edit form.
 *
 * The important line here is between the fields the form actually asks about
 * and the ones only the app writes and has no input at all (`md_path`,
 * `pdf_paths`). A new record legitimately has none of the latter, so creating
 * sends them as empty — but an edit must not, or every save would blank
 * whatever is already stored there. Hence two functions over one shape.
 *
 * `outcomeReason` and `outcomeAt` are managed fields like any other, but
 * their inputs don't live inline in the grid below — they're behind a small
 * prompt that opens the moment `status` is set to a terminal value (see
 * `ApplicationFormDialog`), since that's the one moment they're actually
 * worth asking about. `outcomeAt` also gets a default the app fills in
 * itself (today's date, stamped server-side the moment status turns
 * terminal) — the prompt just lets it be corrected. Reopening edit on an
 * already-decided application still shows whatever was saved there, via
 * `toFormState`, same as every other field.
 */
import type { Application, NewApplication } from '@/api/types'

export interface FormState {
  status: Application['status']
  company: string
  role: string
  urlPrimary: string
  urlSecondary: string
  location: string
  workMode: string
  contractType: string
  cvVariant: string
  salaryAsked: string
  salaryCurrency: string
  salaryPeriod: string
  language: string
  appliedAt: string
  nextActionDate: string
  outcomeReason: string
  outcomeAt: string
  tags: string
}

/**
 * Exactly the fields the form owns — anything outside this is left untouched
 * on save. `screeningQA` lives on its own section on the detail page
 * (`ScreeningQASection`), patched directly, same reasoning as `mdPath`/
 * `pdfPaths`: a list the app builds up over time, not something typed once
 * in the create/edit dialog.
 */
export type ManagedFields = Omit<NewApplication, 'mdPath' | 'pdfPaths' | 'screeningQA'>

export const EMPTY_FORM: FormState = {
  status: 'Draft',
  company: '',
  role: '',
  urlPrimary: '',
  urlSecondary: '',
  location: '',
  workMode: '',
  contractType: '',
  cvVariant: '',
  salaryAsked: '',
  salaryCurrency: '',
  salaryPeriod: '',
  language: '',
  appliedAt: '',
  nextActionDate: '',
  outcomeReason: '',
  outcomeAt: '',
  tags: '',
}

export function toFormState(app: Application): FormState {
  return {
    status: app.status,
    company: app.company,
    role: app.role,
    urlPrimary: app.urlPrimary,
    urlSecondary: app.urlSecondary,
    location: app.location,
    workMode: app.workMode,
    contractType: app.contractType,
    cvVariant: app.cvVariant,
    salaryAsked: app.salaryAsked == null ? '' : String(app.salaryAsked),
    salaryCurrency: app.salaryCurrency,
    salaryPeriod: app.salaryPeriod,
    language: app.language,
    appliedAt: app.appliedAt,
    nextActionDate: app.nextActionDate,
    outcomeReason: app.outcomeReason,
    outcomeAt: app.outcomeAt,
    tags: app.tags.join(', '),
  }
}

/** The patch sent when editing: the form's own fields and nothing else. */
export function toManagedFields(form: FormState): ManagedFields {
  return {
    status: form.status,
    company: form.company.trim(),
    role: form.role.trim(),
    urlPrimary: form.urlPrimary.trim(),
    urlSecondary: form.urlSecondary.trim(),
    location: form.location.trim(),
    workMode: form.workMode.trim(),
    contractType: form.contractType.trim(),
    cvVariant: form.cvVariant.trim(),
    salaryAsked: form.salaryAsked === '' ? null : Number(form.salaryAsked),
    salaryCurrency: form.salaryCurrency.trim(),
    salaryPeriod: form.salaryPeriod,
    language: form.language.trim(),
    appliedAt: form.appliedAt,
    nextActionDate: form.nextActionDate,
    outcomeReason: form.outcomeReason.trim(),
    outcomeAt: form.outcomeAt,
    tags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  }
}

/** A brand-new record: the form's fields, plus the empties a fresh application really has. */
export function toNewApplication(form: FormState): NewApplication {
  return {
    ...toManagedFields(form),
    mdPath: '',
    pdfPaths: [],
    screeningQA: [],
  }
}
