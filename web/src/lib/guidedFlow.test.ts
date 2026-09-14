import { describe, expect, it } from 'vitest'
import { EMPTY_PROFILE, type JobPosting, type JobQuestion, type QuestionBankEntry } from '@/api/types'
import {
  GuidedExtractionError,
  answerWarning,
  answersForAi,
  applyAnswersToBank,
  buildJobFieldsPrompt,
  buildQuestionsExtractionPrompt,
  contractTypeFromEmployment,
  detectConflicts,
  fieldsFromPostings,
  jobHeaderLine,
  looksLikeDifferentJobs,
  mergePostings,
  mergeQuestions,
  newGuidedState,
  parseExtractedJobFields,
  parseExtractedQuestions,
  parseGuidedState,
  planAnswers,
  questionHint,
  resumeStep,
  sameDescription,
  sourceLabel,
  type GuidedAnswer,
} from './guidedFlow'

const DESCRIPTION =
  'Location: Remote from within Europe; open for contractors. We are looking for a Product Manager to lead strategic product direction ' +
  'for our core platform offerings, with deep technical knowledge of cloud systems, virtualisation and storage.'

function posting(over: Partial<JobPosting> = {}): JobPosting {
  return {
    url: 'https://www.linkedin.com/jobs/view/4460401606/',
    source: 'linkedin',
    found: true,
    error: '',
    title: 'Product Manager (Core/Storage)',
    company: 'Virtuozzo',
    location: 'Belgrade, Serbia',
    workMode: '',
    employmentType: 'Contract',
    description: DESCRIPTION,
    questions: [],
    hasCoverLetterField: null,
    ...over,
  }
}

const bamboo = posting({
  url: 'https://virtuozzo.bamboohr.com/careers/497',
  source: 'bamboohr',
  employmentType: 'Contractor',
  location: 'Belgrade, Serbia',
  workMode: 'Remote',
  hasCoverLetterField: false,
  questions: [
    { question: 'Please put your expected salary range here. Express it in USD gross yearly.', type: 'short', required: true, options: [] },
    { question: 'Do you live in USA?', type: 'yes_no', required: true, options: [] },
  ],
})

describe('step 2: merging fetched postings', () => {
  it('keeps one copy of the same description, merges questions, and knows there is no cover-letter field', () => {
    const merged = mergePostings([posting(), bamboo, posting({ url: 'https://x', found: false, error: 'HTTP 999', description: '' })])
    expect(merged.jd).toBe(DESCRIPTION)
    expect(merged.found).toHaveLength(2)
    expect(merged.questions).toHaveLength(2)
    expect(merged.hasCoverLetterField).toBe(false)
  })

  it('keeps both descriptions, labelled, when they differ', () => {
    const other = posting({ source: 'generic', url: 'https://careers.example.com/pm', description: 'A completely different posting about logistics software and routing teams in Lisbon.' })
    const merged = mergePostings([posting(), other])
    expect(merged.jd).toBe(`[linkedin]\n${DESCRIPTION}\n\n[careers.example.com]\nA completely different posting about logistics software and routing teams in Lisbon.`)
    expect(merged.hasCoverLetterField).toBeNull()
  })

  it('treats near-identical wording as the same description', () => {
    expect(sameDescription(DESCRIPTION, DESCRIPTION.replace('Europe;', 'Europe,  '))).toBe(true)
    expect(sameDescription(DESCRIPTION, 'Senior accountant for a retail chain.')).toBe(false)
    expect(sameDescription('', DESCRIPTION)).toBe(false)
  })

  it('labels sources by adapter, or by host for a generic page', () => {
    expect(sourceLabel(posting())).toBe('linkedin')
    expect(sourceLabel({ source: 'generic', url: 'https://www.example.com/jobs/1' })).toBe('example.com')
  })

  it('maps employment wording onto contract types', () => {
    expect(contractTypeFromEmployment('Contractor*')).toBe('Contract')
    expect(contractTypeFromEmployment('Freelance / P.IVA')).toBe('Freelance')
    expect(contractTypeFromEmployment('FULL_TIME')).toBe('Full-time')
    expect(contractTypeFromEmployment('Tempo indeterminato')).toBe('Full-time')
    expect(contractTypeFromEmployment('Part-time')).toBe('Part-time')
    expect(contractTypeFromEmployment('')).toBe('')
  })
})

describe('step 2: conflicts between sources', () => {
  it('reports only the fields sources disagree on, with who said what', () => {
    const conflicts = detectConflicts([posting(), bamboo, posting({ source: 'generic', url: 'https://careers.virtuozzo.com/pm', location: 'Remote, Europe', company: 'Virtuozzo Inc.' })])
    expect(conflicts).toEqual([
      {
        field: 'location',
        values: [
          { value: 'Belgrade, Serbia', sources: ['linkedin', 'bamboohr'] },
          { value: 'Remote, Europe', sources: ['careers.virtuozzo.com'] },
        ],
      },
    ])
  })

  it('reports nothing for a single source', () => {
    expect(detectConflicts([posting()])).toEqual([])
  })

  it('tells two different jobs apart from two views of the same one', () => {
    const otherJob = posting({
      url: 'https://www.linkedin.com/jobs/view/4458889609/',
      title: 'Junior Product Manager',
      company: 'ShippyPro',
      location: 'Milan, Lombardy, Italy',
      description: 'CALLING FOR: Junior Product Manager. Come build products people love to use. You have around two years of experience shipping consumer features.',
    })
    expect(looksLikeDifferentJobs([otherJob, bamboo])).toBe(true)
    expect(looksLikeDifferentJobs([posting(), bamboo])).toBe(false)
    expect(looksLikeDifferentJobs([posting({ location: 'Milan' }), bamboo])).toBe(false)
    expect(looksLikeDifferentJobs([otherJob, posting({ url: 'x', found: false, description: '' })])).toBe(false)
  })
})

describe('step 3: fields', () => {
  it('prefills from the first source that has each value', () => {
    expect(fieldsFromPostings([posting({ company: '' }), bamboo], DESCRIPTION)).toMatchObject({
      company: 'Virtuozzo',
      role: 'Product Manager (Core/Storage)',
      location: 'Belgrade, Serbia',
      workMode: 'Remote',
      contractType: 'Contract',
      language: 'en',
    })
  })

  it('builds a prompt carrying each listing\'s facts and asking for notes on contradictions', () => {
    const prompt = buildJobFieldsPrompt(DESCRIPTION, [posting(), bamboo])
    expect(prompt.system).toMatch(/JSON object only/)
    expect(prompt.user).toMatch(/- linkedin \(https:\/\/www\.linkedin\.com\/jobs\/view\/4460401606\/\): title "Product Manager \(Core\/Storage\)"/)
    expect(prompt.user).toMatch(/"notes"/)
    expect(prompt.user).toContain(DESCRIPTION)
  })

  it('parses every field, dropping unknown enum values', () => {
    const fields = parseExtractedJobFields(
      'Here you go:\n```json\n' +
        JSON.stringify({
          company: 'Virtuozzo',
          role: 'Product Manager (Core/Storage)',
          location: 'Remote (Europe)',
          workMode: 'Remote',
          contractType: 'Gig',
          language: 'EN',
          salary: '',
          tags: ['Storage', 'virtualisation', ''],
          notes: ['listings say Belgrade, the description says remote within Europe'],
        }) +
        '\n```',
    )
    expect(fields).toEqual({
      company: 'Virtuozzo',
      role: 'Product Manager (Core/Storage)',
      location: 'Remote (Europe)',
      workMode: 'Remote',
      contractType: '',
      language: 'en',
      salary: '',
      tags: ['storage', 'virtualisation'],
      notes: ['listings say Belgrade, the description says remote within Europe'],
    })
  })

  it('throws a GuidedExtractionError when there is no JSON object', () => {
    expect(() => parseExtractedJobFields('sorry, I cannot help with that')).toThrow(GuidedExtractionError)
    expect(() => parseExtractedJobFields('[1, 2]')).toThrow(GuidedExtractionError)
  })

  it('describes the job in one line for the letter prompt', () => {
    expect(jobHeaderLine({ company: 'Virtuozzo', role: 'PM', location: 'Remote (Europe)', workMode: '', contractType: 'Contract' })).toBe(
      'Virtuozzo · PM · Remote (Europe) · Contract',
    )
  })
})

describe('step 4: extracting questions', () => {
  it('mentions the screenshots only when there are some, and asks for every question', () => {
    expect(buildQuestionsExtractionPrompt('1. Why us?', 0).user).not.toMatch(/screenshot/)
    expect(buildQuestionsExtractionPrompt('', 2).user).toMatch(/2 attached screenshots/)
    expect(buildQuestionsExtractionPrompt('x', 1).user).toMatch(/however many there are/)
  })

  it('reads the requested {"questions": [...]} shape, however many questions', () => {
    const reply = JSON.stringify({
      questions: Array.from({ length: 15 }, (_, i) => ({ question: `Question ${i + 1}?`, type: 'short', options: [], answer: '' })),
    })
    expect(parseExtractedQuestions(reply)).toHaveLength(15)
  })

  it('reads a one-string /generate-shaped reply and a many-string one', () => {
    const inner = JSON.stringify([{ question: 'Why us?', answer: '' }, { question: 'Notice period?', answer: '30 days' }])
    expect(parseExtractedQuestions(JSON.stringify({ answers: [inner] })).map((q) => q.question)).toEqual(['Why us?', 'Notice period?'])
    expect(parseExtractedQuestions(JSON.stringify({ answers: ['Why us?', 'Notice period?', 'Salary?'] }))).toHaveLength(3)
  })

  it('reads a bare array, normalises types and options, and drops duplicates and blanks', () => {
    const questions = parseExtractedQuestions(
      JSON.stringify([
        { question: 'Do you live in USA?', type: 'Yes/No' },
        { question: 'Seniority', options: ['Mid', 'Senior'] },
        { question: 'Anything else?', type: 'paragraph' },
        { label: 'Work permit', options: ['Yes', 'No'] },
        { question: 'do you live in usa' },
        { question: '' },
        'Why this role?',
      ]),
    )
    expect(questions.map((q) => [q.question, q.type, q.options])).toEqual([
      ['Do you live in USA?', 'yes_no', []],
      ['Seniority', 'choice', ['Mid', 'Senior']],
      ['Anything else?', 'long', []],
      ['Work permit', 'yes_no', []],
      ['Why this role?', 'short', []],
    ])
  })

  it('reads questions whatever the model named the keys', () => {
    expect(
      parseExtractedQuestions(JSON.stringify({ formQuestions: [{ questionText: 'Why us?' }, { question: { text: 'Notice period?' } }, { title: 'Start date?' }] })).map((q) => q.question),
    ).toEqual(['Why us?', 'Notice period?', 'Start date?'])
  })

  it('throws when the reply has no list of questions', () => {
    expect(() => parseExtractedQuestions('no json here')).toThrow(GuidedExtractionError)
    expect(() => parseExtractedQuestions('{"foo": 1}')).toThrow(GuidedExtractionError)
  })

  it('merges pasted questions into found ones without duplicates', () => {
    const found: JobQuestion[] = [{ question: 'Do you live in USA?', type: 'yes_no', required: true, options: [] }]
    expect(mergeQuestions(found, [{ question: 'Do you live in USA ?', type: 'short', required: false, options: [] }, { question: 'Why us?', type: 'long', required: false, options: [] }]).map((q) => q.question)).toEqual([
      'Do you live in USA?',
      'Why us?',
    ])
  })

  it('hints the answer shape per question type', () => {
    expect(questionHint({ type: 'yes_no', options: [] })).toBe('answer exactly "Yes" or "No"')
    expect(questionHint({ type: 'choice', options: ['A', 'B'] })).toBe('answer with exactly one of: A | B')
    expect(questionHint({ type: 'long', options: [] })).toBeUndefined()
  })
})

describe('step 4: answering', () => {
  const bank: QuestionBankEntry[] = [
    { id: 'QST-1', key: 'notice_period', question: 'What is your notice period?', variants: ['What is your notice period?'], answer: '30 days', tags: [], updatedAt: '' },
    { id: 'QST-2', key: 'salary_expectation', question: 'What are your salary expectations?', variants: ['What are your salary expectations?'], answer: '€45,000 EUR', tags: [], updatedAt: '' },
    { id: 'QST-3', key: 'live_milan', question: 'Do you live in Milan, Italy?', variants: ['Do you live in Milan, Italy?'], answer: 'No', tags: [], updatedAt: '' },
  ]
  const profile = { ...EMPTY_PROFILE, salaryRanges: [{ currency: 'USD', seniority: 'Mid', period: 'Year', min: 55000, max: 68000 }] }
  const ctx = { bank, profile, job: { role: 'Product Manager', contractType: 'Contract' }, lang: 'en' as const }

  it('answers from the form, the profile (salary), the bank, and leaves the rest for the AI', () => {
    const answers = planAnswers(
      [
        { question: 'Preferred name', type: 'short', required: false, options: [], answer: 'Leo' },
        { question: 'Please put your expected salary range here, in USD gross yearly', type: 'short', required: true, options: [] },
        { question: 'What is your notice period?', type: 'short', required: true, options: [] },
        { question: 'Do you live in USA?', type: 'yes_no', required: true, options: [] },
      ],
      ctx,
    )
    expect(answers.map((a) => [a.source, a.answer, a.bankMode])).toEqual([
      ['form', 'Leo', 'new'],
      ['profile', '$55,000–68,000 USD gross annual', 'new'],
      ['bank', '30 days', 'skip'],
      ['ai', '', 'new'],
    ])
    expect(answers[1].salary).toBe(true)
    expect(answers[3].closestId).toBe('QST-3')
    expect(answersForAi(answers)).toEqual([3])
  })

  it('never answers a salary question from the bank, even when the bank matches it', () => {
    const [answer] = planAnswers([{ question: 'What are your salary expectations?', type: 'short', required: true, options: [] }], {
      ...ctx,
      profile: EMPTY_PROFILE,
    })
    expect(answer).toMatchObject({ source: 'profile', answer: '' })
  })

  it('warns about answers that do not fit the question', () => {
    const a = (over: Partial<GuidedAnswer>) => ({ question: 'q', type: 'short' as const, options: [], answer: 'x', required: false, ...over })
    expect(answerWarning(a({ question: 'Your expected salary range?', answer: '$82,000 USD' }))).toBe('range')
    expect(answerWarning(a({ question: 'Your expected salary range?', answer: '$75,000–85,000 USD' }))).toBeNull()
    expect(answerWarning(a({ type: 'yes_no', answer: 'I live in Turin' }))).toBe('yesNo')
    expect(answerWarning(a({ type: 'yes_no', answer: 'Sì' }))).toBeNull()
    expect(answerWarning(a({ type: 'choice', options: ['Mid', 'Senior'], answer: 'Lead' }))).toBe('choice')
    expect(answerWarning(a({ answer: '', required: true }))).toBe('empty')
  })
})

describe('step 4: saving to the question bank', () => {
  const bank: QuestionBankEntry[] = [
    { id: 'QST-1', key: 'live_milan', question: 'Do you live in Milan, Italy?', variants: ['Do you live in Milan, Italy?'], answer: 'No', tags: [], updatedAt: 'old' },
    { id: 'QST-2', key: 'notice', question: 'What is your notice period?', variants: ['What is your notice period?'], answer: '30 days', tags: [], updatedAt: 'old' },
  ]
  let n = 0
  const newId = () => `QST-new-${++n}`
  const answer = (over: Partial<GuidedAnswer>): GuidedAnswer => ({
    question: 'q',
    type: 'short',
    required: false,
    options: [],
    answer: '',
    source: 'ai',
    note: '',
    matchId: '',
    closestId: '',
    closestKey: '',
    bankMode: 'new',
    salary: false,
    ...over,
  })

  it('adds new entries, adds a phrasing to the closest entry, and leaves unchanged or skipped ones alone', () => {
    n = 0
    const next = applyAnswersToBank(
      bank,
      [
        answer({ question: 'Why us?', answer: 'Because.' }),
        answer({ question: 'Do you live in USA?', answer: 'No', bankMode: 'phrasing', closestId: 'QST-1' }),
        answer({ question: 'What is your notice period?', answer: '30 days', source: 'bank', matchId: 'QST-2', bankMode: 'skip' }),
        answer({ question: 'Skipped?', answer: 'x', bankMode: 'skip' }),
        answer({ question: 'Blank?', answer: '  ' }),
      ],
      'now',
      newId,
    )
    expect(next).toHaveLength(3)
    expect(next[0]).toMatchObject({ variants: ['Do you live in Milan, Italy?', 'Do you live in USA?'], answer: 'No', updatedAt: 'now' })
    expect(next[1]).toBe(bank[1])
    expect(next[2]).toMatchObject({ id: 'QST-new-1', key: 'why_us', question: 'Why us?', variants: ['Why us?'], answer: 'Because.' })
  })

  it('updates a bank entry whose answer was edited', () => {
    const next = applyAnswersToBank(bank, [answer({ question: 'Notice period?', answer: '60 days', source: 'bank', matchId: 'QST-2', bankMode: 'skip' })], 'now', newId)
    expect(next[1]).toMatchObject({ answer: '60 days', variants: ['What is your notice period?', 'Notice period?'] })
  })

  it('always saves a salary answer as its own entry, tagged salary', () => {
    n = 0
    const next = applyAnswersToBank(
      bank,
      [answer({ question: 'Expected salary range in USD?', answer: '$75,000–85,000 USD gross annual', source: 'profile', salary: true, bankMode: 'phrasing', closestId: 'QST-2' })],
      'now',
      newId,
    )
    expect(next[1]).toBe(bank[1])
    expect(next[2]).toMatchObject({ question: 'Expected salary range in USD?', tags: ['salary'] })
  })

  it('does not add the same question and answer twice', () => {
    const once = applyAnswersToBank(bank, [answer({ question: 'Why us?', answer: 'Because.' })], 'now', newId)
    expect(applyAnswersToBank(once, [answer({ question: 'Why us?', answer: 'Because.' })], 'now', newId)).toHaveLength(once.length)
  })
})

describe('progress', () => {
  it('round-trips a stored state and rejects anything else', () => {
    const state = { ...newGuidedState('APP-1', 'now'), step: 5 as const, jd: DESCRIPTION, questionsSkipped: true }
    expect(parseGuidedState(JSON.stringify(state), 'APP-1')).toEqual(state)
    expect(parseGuidedState('', 'APP-1')).toBeNull()
    expect(parseGuidedState('not json', 'APP-1')).toBeNull()
    expect(parseGuidedState('{"version": 2}', 'APP-1')).toBeNull()
  })

  it('reopens at the stored step, never before review; at review when nothing is stored', () => {
    expect(resumeStep(null)).toBe(3)
    expect(resumeStep({ ...newGuidedState('APP-1', ''), step: 6 })).toBe(6)
    expect(resumeStep({ ...newGuidedState('APP-1', ''), step: 2 })).toBe(3)
  })
})
