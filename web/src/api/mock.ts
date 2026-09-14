/**
 * In-memory fixtures, serving two jobs.
 *
 * 1. Mock mode — no `VITE_API_URL` configured, so the whole app runs offline.
 * 2. The signed-out demo, where a real backend exists but nobody is signed
 *    in, and every read and write is answered from here instead (see
 *    `setDemoMode` in `api/client.ts`).
 *
 * Because of (2) these are not only test data: they are what a visitor is
 * shown. Every company, person, number and email below is invented, and the
 * set deliberately covers all eight statuses, all three languages and a
 * couple of applications at different round counts — an ordering or a
 * grouping that has no rows cannot be seen.
 */
import type { Application, EvidenceItem, Interview, JobPosting, Profile, QuestionBankEntry } from './types'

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
    location: 'Remote',
    workMode: 'Remote',
    contractType: 'Full-time',
    salaryAsked: '95000',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '2026-09-10',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['product', 'b2b'],
    screeningQA: [],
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
    location: 'Lisbon, Italy',
    workMode: 'Hybrid',
    contractType: 'Full-time',
    salaryAsked: '',
    salaryCurrency: '',
    salaryPeriod: '',
    nextActionDate: '',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['tpm'],
    screeningQA: [],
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
    location: 'Milano, Italy',
    workMode: 'On-site',
    contractType: 'Full-time',
    salaryAsked: '60000',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '',
    outcomeReason: 'position filled internally',
    outcomeAt: '2026-05-02',
    mdPath: '',
    pdfPaths: [],
    tags: ['se'],
    screeningQA: [],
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
    location: 'Remote',
    workMode: 'Remote',
    contractType: 'Full-time',
    salaryAsked: '',
    salaryCurrency: '',
    salaryPeriod: '',
    nextActionDate: '',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['data'],
    screeningQA: [],
  },
  {
    id: 'APP-5',
    createdAt: '2026-07-14T09:00:00.000Z',
    appliedAt: '2026-07-15',
    status: 'Final / Offer',
    company: 'Meridian Health',
    role: 'Director of Product',
    urlPrimary: 'https://example.com/jobs/meridian-dop',
    urlSecondary: 'https://example.com/meridian/careers',
    language: 'en',
    location: 'Lisbon, Portugal',
    workMode: 'Hybrid',
    contractType: 'Full-time',
    salaryAsked: '110000',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '2026-09-12',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['product', 'health', 'leadership'],
    screeningQA: [],
  },
  {
    id: 'APP-6',
    createdAt: '2026-08-19T09:00:00.000Z',
    appliedAt: '2026-08-20',
    status: 'Screening',
    company: 'Lumen Foundry',
    role: 'Responsable de Producto',
    urlPrimary: 'https://example.com/jobs/lumen-rp',
    urlSecondary: '',
    language: 'es',
    location: 'Madrid, Spain',
    workMode: 'Remote',
    contractType: 'Full-time',
    salaryAsked: '6800',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Month',
    // Deliberately in the past, so the overdue badge is visible in the demo.
    nextActionDate: '2026-09-01',
    outcomeReason: '',
    outcomeAt: '',
    mdPath: '',
    pdfPaths: [],
    tags: ['product', 'marketplace'],
    screeningQA: [
      { question: '¿Por qué quieres trabajar en Lumen Foundry?', answer: 'growth-stage marketplace, remote-first, EU timezone' },
      { question: '¿Cuál es tu disponibilidad de inicio?', answer: '4 weeks notice' },
    ],
  },
  {
    id: 'APP-7',
    createdAt: '2026-02-02T09:00:00.000Z',
    appliedAt: '2026-02-03',
    status: 'Ghosted',
    company: 'Cobalt Works',
    role: 'Product Owner',
    urlPrimary: 'https://example.com/jobs/cobalt-po',
    urlSecondary: '',
    language: 'it',
    location: 'Bologna, Italy',
    workMode: 'Hybrid',
    contractType: 'Contract',
    salaryAsked: '420',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Day',
    nextActionDate: '',
    outcomeReason: 'two follow-ups, no reply after the second round — stopped waiting in May',
    outcomeAt: '2026-05-18',
    mdPath: '',
    pdfPaths: [],
    tags: ['po', 'logistics'],
    screeningQA: [],
  },
  {
    id: 'APP-8',
    createdAt: '2026-01-12T09:00:00.000Z',
    appliedAt: '2026-01-13',
    status: 'Withdrawn',
    company: 'Delta Provisions',
    role: 'Group Product Manager',
    urlPrimary: 'https://example.com/jobs/delta-gpm',
    urlSecondary: '',
    language: 'en',
    location: 'Porto, Portugal',
    workMode: 'On-site',
    contractType: 'Full-time',
    salaryAsked: '88000',
    salaryCurrency: 'EUR',
    salaryPeriod: 'Year',
    nextActionDate: '',
    outcomeReason: 'five days on-site was never going to work; pulled out before the final round',
    outcomeAt: '2026-01-30',
    mdPath: '',
    pdfPaths: [],
    tags: ['product', 'retail'],
    screeningQA: [],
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
  {
    id: 'INT-3',
    applicationId: 'APP-5',
    date: '2026-07-28',
    round: '1',
    format: 'Phone',
    contactName: 'Alex Moreau',
    contactRole: 'Recruiter',
    contactEmail: 'alex@meridianhealth.example',
    contactPhone: '+351 900 000 000',
    notes: 'Screening call — budget confirmed at the top of the range.',
    outcome: 'passed',
  },
  {
    id: 'INT-4',
    applicationId: 'APP-5',
    date: '2026-08-11',
    round: '2',
    format: 'Google Meet',
    contactName: 'Dr. Ines Carvalho',
    contactRole: 'VP Product',
    contactEmail: 'ines@meridianhealth.example',
    contactPhone: '',
    notes: 'Product sense, then a long detour into regulated-data constraints.',
    outcome: 'passed',
  },
  {
    id: 'INT-5',
    applicationId: 'APP-5',
    date: '2026-09-12',
    round: '3',
    format: 'In person',
    contactName: 'Dr. Ines Carvalho',
    contactRole: 'VP Product',
    contactEmail: 'ines@meridianhealth.example',
    contactPhone: '',
    notes: 'Final panel in Lisbon. Bring the retention teardown.',
    outcome: '',
  },
  {
    id: 'INT-6',
    applicationId: 'APP-7',
    date: '2026-02-20',
    round: '1',
    format: 'Teams',
    contactName: 'Marco Bellini',
    contactRole: 'Delivery Lead',
    contactEmail: 'marco@cobaltworks.example',
    contactPhone: '',
    notes: 'Andato bene. Dopo il secondo giro, silenzio.',
    outcome: 'passed',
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
    { code: 'it', level: 'Working' },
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
  {
    id: 'EVI-2',
    oneLine: {
      en: 'Cut checkout failures 22% by rebuilding the payment retry path.',
      // One item carries frozen it/es overrides, so the "translate at
      // generation time vs. use the approved wording" distinction is visible.
      it: 'Ridotto del 22% i pagamenti falliti riscrivendo la logica di retry al checkout.',
      es: 'Reduje un 22% los pagos fallidos reescribiendo la lógica de reintentos del checkout.',
    },
    paragraph: {
      en: 'Failed payments were quietly costing more than the whole growth budget. I instrumented the checkout, found three retry paths that gave up too early, and rewrote them behind a flag. Failures fell 22% in six weeks and stayed down.',
      it: '',
      es: '',
    },
    metrics: ['22% fewer failed payments', '6 weeks from instrumentation to rollout'],
    tags: ['payments', 'checkout', 'reliability', 'b2c'],
  },
  {
    id: 'EVI-3',
    oneLine: {
      en: 'Took a four-person team through a platform migration with no missed release.',
      it: '',
      es: '',
    },
    paragraph: {
      en: 'The old platform was out of support and the team had never run a migration. I split it into eleven reversible steps, put one behind each sprint, and kept the release train running throughout. It shipped a week early with no rollback.',
      it: '',
      es: '',
    },
    metrics: ['11 reversible steps, 0 rollbacks', 'shipped 1 week early'],
    tags: ['platform', 'migration', 'leadership', 'delivery'],
  },
]

export const MOCK_QUESTIONS: QuestionBankEntry[] = [
  {
    id: 'QST-1',
    key: 'notice_period',
    question: 'What is your notice period?',
    variants: [
      'What is your notice period?',
      'Qual è il tuo preavviso?',
      'Quali sono i tuoi tempi di preavviso?',
      '¿Cuál es tu periodo de preaviso?',
      'When can you start?',
    ],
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
  {
    id: 'QST-4',
    key: 'salary_expectations',
    question: 'What are your salary expectations?',
    variants: [
      'What are your salary expectations?',
      'Quali sono le tue aspettative economiche?',
      '¿Cuáles son tus expectativas salariales?',
      'What compensation are you looking for?',
    ],
    answer: '€70–90k for a senior product role, negotiable on the rest of the package.',
    tags: ['compensation', 'logistics'],
    updatedAt: '2026-07-15T09:00:00.000Z',
  },
  {
    id: 'QST-5',
    key: 'remote_preference',
    question: 'Are you open to hybrid or on-site work?',
    variants: [
      'Are you open to hybrid or on-site work?',
      'Sei disponibile a lavorare in sede?',
      '¿Estás dispuesto a trabajar de forma híbrida?',
      'What is your preferred working arrangement?',
    ],
    answer: 'Remote by default, hybrid up to two days a week if the office is in Lisbon.',
    tags: ['logistics', 'location'],
    updatedAt: '2026-08-20T09:00:00.000Z',
  },
  {
    id: 'QST-6',
    key: 'biggest_achievement',
    question: 'What achievement are you most proud of?',
    variants: [
      'What achievement are you most proud of?',
      'Qual è il risultato di cui vai più fiero?',
      '¿De qué logro estás más orgulloso?',
      'Tell us about your proudest piece of work.',
    ],
    answer:
      'Rebuilding the payment retry path: failed checkouts fell 22% in six weeks, and the fix held after I left the team.',
    tags: ['motivation', 'evidence'],
    updatedAt: '2026-07-02T09:00:00.000Z',
  },
  {
    id: 'QST-7',
    key: 'availability_start',
    question: 'What is your earliest start date?',
    variants: [
      'What is your earliest start date?',
      'Da quando saresti disponibile?',
      '¿Cuándo podrías incorporarte?',
    ],
    answer: 'Thirty days from signing, or sooner if the notice is bought out.',
    tags: ['logistics'],
    updatedAt: '2026-08-01T09:00:00.000Z',
  },
]

export const MOCK_VOICE = `# voice

- direct, concrete, no filler openers
- lead with the result, not the task
- one honest caveat beats an inflated claim
`

export const MOCK_CVS: Record<'en' | 'it' | 'es', string> = {
  en: `# Jordan Rivera

Lisbon, Portugal · jordan@example.com

## Experience

### Senior Product Manager — Northwind Robotics (2022–present)
- Rebuilt the payment retry path; failed checkouts down 22% in six weeks.
- Ran a platform migration in eleven reversible steps, no missed release.

### Product Manager — Fictive Systems (2019–2022)
- Redesigned self-service onboarding; 0 → 1,000+ active connections.

## Education

BSc Computer Science — Fictional University, 2018`,
  it: `# Jordan Rivera

Lisbona, Portogallo · jordan@example.com

## Esperienza

### Senior Product Manager — Northwind Robotics (2022–oggi)
- Riscritta la logica di retry dei pagamenti: checkout falliti -22% in sei settimane.
- Migrazione di piattaforma in undici passi reversibili, senza saltare una release.

### Product Manager — Fictive Systems (2019–2022)
- Ridisegnato l'onboarding self-service: da 0 a oltre 1.000 connessioni attive.

## Formazione

Laurea triennale in Informatica — Fictional University, 2018`,
  es: `# Jordan Rivera

Lisboa, Portugal · jordan@example.com

## Experiencia

### Senior Product Manager — Northwind Robotics (2022–actualidad)
- Reescribí la lógica de reintentos de pago: los checkouts fallidos bajaron un 22% en seis semanas.
- Migración de plataforma en once pasos reversibles, sin perder una sola release.

### Product Manager — Fictive Systems (2019–2022)
- Rediseñé el onboarding self-service: de 0 a más de 1.000 conexiones activas.

## Formación

Grado en Informática — Fictional University, 2018`,
}

/**
 * What the sample "fetch the job posting" step returns for any URL — an
 * invented company, like everything else here. A LinkedIn URL comes back as
 * not found, so the demo shows the fallback to pasting too.
 */
export function mockJobPosting(url: string): JobPosting {
  if (/linkedin\.com/i.test(url)) {
    return {
      url,
      source: 'linkedin',
      found: false,
      error: 'LinkedIn asked to sign in (sample)',
      title: '',
      company: '',
      location: '',
      workMode: '',
      employmentType: '',
      description: '',
      questions: [],
      hasCoverLetterField: null,
    }
  }
  return {
    url,
    source: 'generic',
    found: true,
    error: '',
    title: 'Senior Product Manager, Routing',
    company: 'Brightline Freight',
    location: 'Lisbon, Portugal',
    workMode: 'Hybrid',
    employmentType: 'Full-time',
    description: [
      'Brightline Freight builds route-planning software for mid-size logistics fleets.',
      '',
      'We are looking for a Senior Product Manager to own the routing platform end to end: discovery, roadmap and delivery with a team of eight engineers.',
      '',
      'What you bring:',
      '- 5+ years of B2B SaaS product management',
      '- Experience with APIs and integrations with partner systems',
      '- Comfort with data: you define KPIs and make decisions from them',
      '',
      'Hybrid from our Lisbon office, two days a week. Remote within Portugal is possible for the right person.',
    ].join('\n'),
    questions: [
      { question: 'What are your salary expectations? (gross annual, EUR)', type: 'short', required: true, options: [] },
      { question: 'Do you have the right to work in Portugal?', type: 'yes_no', required: true, options: [] },
    ],
    hasCoverLetterField: true,
  }
}
