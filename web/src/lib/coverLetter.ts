/**
 * Cover letters: one stored body per (application, language) — not one
 * template with string swaps, three separate ones, selected by the
 * application's own language but overridable, since occasionally a letter is
 * worth writing in a language other than the one the application itself is
 * filed in.
 *
 * What differs across languages: the salutation, the subject line, the
 * sign-off, the date format (`Intl.DateTimeFormat` handles this correctly on
 * its own — no hardcoded month-name table needed), and — italian only — a
 * standard GDPR processing-consent line, which application forms in Italy
 * routinely expect and the other two don't.
 *
 * What's deliberately NOT localized: the city name in the dateline. Doing
 * that properly (Lisbona / Lisbon / Lisboa for the same city) would need a
 * translation table for arbitrary place names, which isn't data this app
 * has — `profile.location` is free text the user typed once. Showing it
 * verbatim regardless of letter language is a small polish gap, not a
 * functional one: every reader understands "Lisbona" is a city.
 */
import { CV_LANGUAGES, type Application, type CvLanguage, type Profile } from '@/api/types'

export { CV_LANGUAGES as COVER_LETTER_LANGUAGES }

/** Where a language variant's editable body lives on cPanel — cover-letters/<id>-<lang>.md, per cpanel/README.md's path scheme. */
export function coverLetterBodyPath(applicationId: string, lang: CvLanguage): string {
  return `cover-letters/${applicationId}-${lang}.md`
}

/** Where a generated PDF lands once rendered. */
export function coverLetterPdfPath(applicationId: string, lang: CvLanguage): string {
  return `cover-letters/${applicationId}-${lang}.pdf`
}

/** application.language may be empty, or a code other than the three cover-letter languages (data entered by hand) — fall back to english rather than crashing the language selector. */
export function defaultCoverLetterLanguage(application: Application): CvLanguage {
  const lang = application.language as CvLanguage
  return (CV_LANGUAGES as readonly string[]).includes(lang) ? lang : 'en'
}

const LOCALE: Record<CvLanguage, string> = { en: 'en-US', it: 'it-IT', es: 'es-ES' }

const SALUTATION: Record<CvLanguage, string> = {
  en: 'Dear Hiring Team,',
  it: 'Gentile Team di Selezione,',
  es: 'Estimado equipo de selección,',
}

const SIGN_OFF: Record<CvLanguage, string> = {
  en: 'Best regards,',
  it: 'Cordiali saluti,',
  es: 'Saludos cordiales,',
}

/** Standard GDPR personal-data-processing consent line — boilerplate Italian application forms routinely expect, not present in english/spanish letters. */
const GDPR_LINE_IT = 'Autorizzo il trattamento dei miei dati personali ai sensi del Regolamento UE 2016/679 (GDPR).'

function subjectLine(lang: CvLanguage, role: string, company: string): string {
  switch (lang) {
    case 'it':
      return `Oggetto: candidatura per il ruolo di ${role} presso ${company}`
    case 'es':
      return `Ref: candidatura al puesto de ${role} en ${company}`
    default:
      return `Re: application for ${role} at ${company}`
  }
}

/** Assembles the full letter — dateline, salutation, subject, the stored body verbatim, the GDPR line (italian only), sign-off — as one block of plain text ready to copy/paste or render to PDF. */
export function buildCoverLetter(
  application: Application,
  profile: Profile,
  body: string,
  lang: CvLanguage,
  now: Date = new Date(),
): string {
  const formattedDate = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  const dateLine = profile.location ? `${profile.location}, ${formattedDate}` : formattedDate

  const lines = [dateLine, '', SALUTATION[lang], '', subjectLine(lang, application.role, application.company), '', body.trim()]
  if (lang === 'it') lines.push('', GDPR_LINE_IT)
  lines.push('', SIGN_OFF[lang], profile.fullName)

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
