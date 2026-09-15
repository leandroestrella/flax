/**
 * Cover letters: one stored body per (application, language) — not one
 * template with string swaps, three separate ones, selected by the
 * application's own language but overridable, since occasionally a letter is
 * worth writing in a language other than the one the application itself is
 * filed in.
 *
 * The boilerplate around that body (name/contact header, dateline,
 * salutation, sign-off, and — italian only — a GDPR consent line) is itself
 * an editable template per language, stored on cPanel and edited in Settings
 * — not hardcoded here, since wording is a matter of taste. `renderTemplate`
 * does simple `{{token}}` substitution against `coverLetterVars`; the
 * `DEFAULT_TEMPLATES` below are only the starting point a never-customized
 * template falls back to.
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

/**
 * The name the PDF downloads under — "<full name> Cover Letter <company>.pdf",
 * the way a recruiter's inbox shows it, rather than the stored copy's path,
 * whose file host allows no spaces. Characters no filesystem accepts are
 * dropped, and a missing name or company leaves no stray spaces.
 */
export function coverLetterPdfFileName(fullName: string, company: string): string {
  const clean = (text: string) => text.replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  return `${[clean(fullName), 'Cover Letter', clean(company)].filter(Boolean).join(' ')}.pdf`
}

/** application.language may be empty, or a code other than the three cover-letter languages (data entered by hand) — fall back to english rather than crashing the language selector. */
export function defaultCoverLetterLanguage(application: Application): CvLanguage {
  const lang = application.language as CvLanguage
  return (CV_LANGUAGES as readonly string[]).includes(lang) ? lang : 'en'
}

const LOCALE: Record<CvLanguage, string> = { en: 'en-US', it: 'it-IT', es: 'es-ES' }

/** The tokens a template may use — see `coverLetterVars`. Kept as a type so a typo in a template just renders blank rather than throwing. */
export interface CoverLetterVars {
  fullName: string
  location: string
  phone: string
  email: string
  linkedin: string
  /** location · phone · email · linkedin, whichever of those are actually set — avoids dangling " · " separators when one is blank. */
  contactLine: string
  date: string
  role: string
  company: string
  /** The stored body, trimmed — verbatim, never reworded. */
  body: string
}

/** The profile's LinkedIn link, display-cleaned (no protocol/www) — e.g. linkedin.com/in/name. Falls back to the first link if none is labeled "linkedin" (a profile with exactly one link almost always means that one). */
function linkedinFrom(profile: Profile): string {
  const link = profile.links.find((l) => l.label.toLowerCase().includes('linkedin')) ?? profile.links[0]
  if (!link) return ''
  return link.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
}

export function coverLetterVars(
  application: Application,
  profile: Profile,
  body: string,
  lang: CvLanguage,
  now: Date = new Date(),
): CoverLetterVars {
  const linkedin = linkedinFrom(profile)
  return {
    fullName: profile.fullName,
    location: profile.location,
    phone: profile.phone,
    email: profile.email,
    linkedin,
    contactLine: [profile.location, profile.phone, profile.email, linkedin].filter(Boolean).join(' · '),
    date: new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric' }).format(now),
    role: application.role,
    company: application.company,
    body: body.trim(),
  }
}

const TOKEN_RE = /\{\{(\w+)\}\}/g

/** Simple {{token}} substitution — an unknown token renders as empty rather than throwing, since a template is free text someone can mistype. */
export function renderTemplate(template: string, vars: CoverLetterVars): string {
  return template.replace(TOKEN_RE, (_, key: string) => (key in vars ? vars[key as keyof CoverLetterVars] : ''))
}

/** Standard GDPR personal-data-processing consent line — boilerplate Italian application forms routinely expect, baked into the italian default template (and editable/removable there, like everything else in it). */
const GDPR_LINE_IT = 'Autorizzo il trattamento dei miei dati personali ai sensi del Regolamento UE 2016/679 (GDPR).'

const DEFAULT_TEMPLATES: Record<CvLanguage, string> = {
  en: ['{{fullName}}', '{{contactLine}}', '', '{{date}}', '', '{{role}}, {{company}}', '', 'Dear {{company}} Team,', '', '{{body}}', '', 'Best regards,', '{{fullName}}'].join('\n'),
  it: [
    '{{fullName}}',
    '{{contactLine}}',
    '',
    '{{date}}',
    '',
    '{{role}}, {{company}}',
    '',
    'Gentile Team di {{company}},',
    '',
    '{{body}}',
    '',
    GDPR_LINE_IT,
    '',
    'Cordiali saluti,',
    '{{fullName}}',
  ].join('\n'),
  es: ['{{fullName}}', '{{contactLine}}', '', '{{date}}', '', '{{role}}, {{company}}', '', 'Estimado equipo de {{company}},', '', '{{body}}', '', 'Saludos cordiales,', '{{fullName}}'].join('\n'),
}

export function defaultCoverLetterTemplate(lang: CvLanguage): string {
  return DEFAULT_TEMPLATES[lang]
}

/** Assembles the full letter from a (possibly user-edited) template — ready to copy/paste or render to PDF. Falls back to the built-in default when `template` is empty (never customized). */
export function buildCoverLetter(
  application: Application,
  profile: Profile,
  body: string,
  lang: CvLanguage,
  template: string,
  now: Date = new Date(),
): string {
  const vars = coverLetterVars(application, profile, body, lang, now)
  const effectiveTemplate = template.trim() ? template : defaultCoverLetterTemplate(lang)
  return renderTemplate(effectiveTemplate, vars).replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
