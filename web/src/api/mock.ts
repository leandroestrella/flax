/**
 * In-memory fixtures for mock mode (no `VITE_API_URL` configured).
 *
 * Made-up companies and roles, never real application data — chosen to
 * cover a representative slice of statuses, languages and interview rounds.
 */
import type { Application, EvidenceItem, Interview, Profile, QuestionBankEntry } from './types'

export const MOCK_APPLICATIONS: Application[] = [
  {
    id: 'APP-1',
    createdAt: '2026-06-01T09:00:00.000Z',
    appliedAt: '2026-06-02',
    status: 'Interviewing',
    company: 'Northwind Robotics',
    role: 'Senior Product Manager',
    urlPrimary: 'https://example.com/jobs/northwind-pm',
    urlSecondary: '',
    language: 'en',
    cvVariant: 'en',
    location: 'Remote',
    workMode: 'Remote',
    contractType: 'Full-time',
    salaryAsked: 95000,
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '2026-09-10',
    outcomeReason: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['product', 'b2b'],
  },
  {
    id: 'APP-2',
    createdAt: '2026-05-20T09:00:00.000Z',
    appliedAt: '2026-05-21',
    status: 'Applied',
    company: 'Acme Cloud',
    role: 'Technical Program Manager',
    urlPrimary: 'https://example.com/jobs/acme-tpm',
    urlSecondary: '',
    language: 'en',
    cvVariant: 'en',
    location: 'Lisbon, Italy',
    workMode: 'Hybrid',
    contractType: 'Full-time',
    salaryAsked: null,
    salaryCurrency: '',
    salaryPeriod: '',
    nextActionDate: '',
    outcomeReason: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['tpm'],
  },
  {
    id: 'APP-3',
    createdAt: '2026-04-10T09:00:00.000Z',
    appliedAt: '2026-04-11',
    status: 'Rejected',
    company: 'Fictive Systems',
    role: 'Solutions Engineer',
    urlPrimary: 'https://example.com/jobs/fictive-se',
    urlSecondary: '',
    language: 'it',
    cvVariant: 'it',
    location: 'Milano, Italy',
    workMode: 'On-site',
    contractType: 'Full-time',
    salaryAsked: 60000,
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '',
    outcomeReason: 'position filled internally',
    mdPath: '',
    pdfPaths: [],
    tags: ['se'],
  },
  {
    id: 'APP-4',
    createdAt: '2026-03-01T09:00:00.000Z',
    appliedAt: '',
    status: 'Draft',
    company: 'Riverside Analytics',
    role: 'Data Platform Lead',
    urlPrimary: 'https://example.com/jobs/riverside-dpl',
    urlSecondary: '',
    language: 'en',
    cvVariant: 'en',
    location: 'Remote',
    workMode: 'Remote',
    contractType: 'Full-time',
    salaryAsked: null,
    salaryCurrency: '',
    salaryPeriod: '',
    nextActionDate: '',
    outcomeReason: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['data'],
  },
]

export const MOCK_INTERVIEWS: Interview[] = [
  {
    id: 'INT-1',
    applicationId: 'APP-1',
    date: '2026-06-15',
    round: '1',
    format: 'Video call',
    contactName: 'Jamie Rivers',
    contactRole: 'Hiring Manager',
    contactEmail: 'jamie@northwindrobotics.example',
    contactPhone: '',
    notes: 'Intro call with hiring manager',
    outcome: 'passed',
  },
  {
    id: 'INT-2',
    applicationId: 'APP-1',
    date: '2026-06-25',
    round: '2',
    format: 'Video call',
    contactName: 'Priya Desai',
    contactRole: '',
    contactEmail: '',
    contactPhone: '',
    notes: 'Case study review',
    outcome: '',
  },
]

export const MOCK_PROFILE: Profile = {
  fullName: 'Jordan Rivera',
  email: 'jordan@example.com',
  phone: '+1 555 0100',
  location: 'Lisbon, Portugal',
  citizenships: ['Portugal', 'Brazil'],
  euWorkRights: true,
  noticePeriod: '30 days',
  education: ["BSc Computer Science — Fictional University ('18)"],
  certifications: ['Fictional PM Certificate (2022)'],
  languages: [
    { code: 'en', level: 'Native' },
    { code: 'pt', level: 'Native' },
    { code: 'es', level: 'Professional' },
  ],
  salaryRanges: [{ currency: 'EUR', seniority: 'Senior', period: 'Year', min: 70000, max: 90000 }],
  links: [
    { label: 'Portfolio', url: 'https://example.com' },
    { label: 'GitHub', url: 'https://github.com/example' },
  ],
}

export const MOCK_EVIDENCE: EvidenceItem[] = [
  {
    id: 'EVI-1',
    oneLine: {
      en: 'Redesigned onboarding, growing active connections from zero to 1,000+.',
      it: '',
      es: '',
    },
    paragraph: {
      en: 'Redesigned the self-service onboarding flow and launched a free tier, taking the platform from zero to 1,000+ active connections while tracking adoption through analytics.',
      it: '',
      es: '',
    },
    metrics: ['0 → 1,000+ active connections'],
    tags: ['growth', 'onboarding', 'plg'],
  },
]

export const MOCK_QUESTIONS: QuestionBankEntry[] = [
  {
    id: 'QST-1',
    key: 'notice_period',
    question: 'What is your notice period?',
    variants: ['What is your notice period?', 'Qual è il tuo preavviso?', 'When can you start?'],
    answer: '30 days.',
    tags: ['logistics'],
    updatedAt: '2026-06-01T09:00:00.000Z',
  },
  {
    id: 'QST-2',
    key: 'right_to_work_eu',
    question: 'Do you have the right to work in the EU?',
    variants: ['Do you have the right to work in the EU?', 'Hai il permesso di lavorare in UE?'],
    answer: 'Yes — EU citizen, no sponsorship needed.',
    tags: ['visa', 'eligibility'],
    updatedAt: '2026-05-20T09:00:00.000Z',
  },
  {
    id: 'QST-3',
    key: 'why_this_company',
    question: 'Why do you want to work here?',
    variants: ['Why do you want to work here?', 'Perché vuoi lavorare per noi?'],
    answer: 'One entry per application, in practice — kept here only as a placeholder for the shape.',
    tags: ['motivation'],
    updatedAt: '2026-04-10T09:00:00.000Z',
  },
]

export const MOCK_VOICE = `# voice

- direct, concrete, no filler openers
- lead with the result, not the task
- one honest caveat beats an inflated claim
`

export const MOCK_CVS: Record<'en' | 'it' | 'es', string> = {
  en: '# Jordan Rivera\n\nProduct manager, B2B SaaS. See profile.json for the structured facts.',
  it: '',
  es: '',
}
