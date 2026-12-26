/** The posting reader, run against invented postings in the shape each source answers with (fixtures/). */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { decodeEntities, failedPosting, fetchPostings, htmlToText, isFetchableUrl, normalizeWorkMode, parseJobSource, resolveJobSource } from './postings.ts'

const fixture = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8')
const same = (actual: unknown, wanted: unknown) => expect(actual).toEqual(wanted)
const matches = (text: string | undefined, pattern: RegExp) => expect(text).toMatch(pattern)
const lacks = (text: string, pattern: RegExp) => expect(text).not.toMatch(pattern)
const ok = (value: unknown, message?: string) => expect(value, message).toBeTruthy()

test('decodeEntities handles named, decimal and hex entities', () => {
  same(decodeEntities('Tom &amp; Jerry &#8217;s &#x2014; &nbsp;x'), 'Tom & Jerry ’s —  x'.replace(' ', ' '))
})

test('htmlToText keeps paragraphs and list items readable', () => {
  const text = htmlToText('<p>Intro</p><ul><li>One</li><li>Two</li></ul><script>var x</script><p>End<br>line</p>')
  same(text, 'Intro\n\n- One\n- Two\n\nEnd\nline')
})

test('resolveJobSource maps each known ATS URL to its public API', () => {
  same(resolveJobSource('https://examplia.bamboohr.com/careers/101'), {
    source: 'bamboohr',
    fetchUrl: 'https://examplia.bamboohr.com/careers/101/detail',
    key: 'examplia',
  })
  same(
    resolveJobSource('https://job-boards.greenhouse.io/sampleworks/jobs/8000000001').fetchUrl,
    'https://boards-api.greenhouse.io/v1/boards/sampleworks/jobs/8000000001?questions=true',
  )
  same(
    resolveJobSource('https://boards.greenhouse.io/embed/job_app?for=sampleworks&token=8000000001').fetchUrl,
    'https://boards-api.greenhouse.io/v1/boards/sampleworks/jobs/8000000001?questions=true',
  )
  same(
    resolveJobSource('https://jobs.lever.co/samplelane/10000000-0000-4000-8000-000000000001/apply').fetchUrl,
    'https://api.lever.co/v0/postings/samplelane/10000000-0000-4000-8000-000000000001',
  )
  same(
    resolveJobSource('https://jobs.eu.lever.co/acme/10000000-0000-4000-8000-000000000001').fetchUrl,
    'https://api.eu.lever.co/v0/postings/acme/10000000-0000-4000-8000-000000000001',
  )
  const ashby = resolveJobSource('https://jobs.ashbyhq.com/sampleboard/ABCDEF00-0000-4000-8000-000000000002/application')
  same(ashby.source, 'ashby')
  same(ashby.key, 'abcdef00-0000-4000-8000-000000000002')
  same(
    resolveJobSource('https://www.linkedin.com/jobs/view/4000000001/').fetchUrl,
    'https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/4000000001',
  )
  same(resolveJobSource('https://it.linkedin.com/jobs/view/product-manager-at-examplia-4000000001?trk=x').key, '4000000001')
  same(resolveJobSource('https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4000000001').key, '4000000001')
  same(resolveJobSource('https://example.com/careers/pm').source, 'generic')
})

test('BambooHR: description, location, contract type and the form\'s custom questions', () => {
  const url = 'https://examplia.bamboohr.com/careers/101'
  const posting = parseJobSource(resolveJobSource(url), fixture('bamboohr-detail.json'), url)
  same(posting.found, true)
  same(posting.title, 'Product Manager (Billing)')
  same(posting.company, 'Examplia')
  same(posting.location, 'Porto, Portugal')
  same(posting.employmentType, 'Contractor')
  matches(posting.description, /Remote from within Europe/)
  same(posting.hasCoverLetterField, false)
  same(
    posting.questions.map((q) => [q.type, q.required]),
    [
      ['short', true],
      ['yes_no', true],
    ],
  )
  matches(posting.questions[0]!.question, /expected salary range/)
})

test('Greenhouse: custom questions only (no name/email/resume/LinkedIn), cover letter field detected', () => {
  const url = 'https://job-boards.greenhouse.io/sampleworks/jobs/8000000001'
  const posting = parseJobSource(resolveJobSource(url), fixture('greenhouse-job.json'), url)
  same(posting.found, true)
  same(posting.company, 'Sampleworks')
  same(posting.workMode, 'Remote')
  lacks(posting.description, /&lt;|<div/)
  same(posting.hasCoverLetterField, true)
  const labels = posting.questions.map((q) => q.question)
  ok(!labels.some((l) => /first name|email|resume|linkedin/i.test(l)), labels.join(' | '))
  ok(labels.length > 0)
})

test('Lever: plain description plus its lists, commitment and workplace type', () => {
  const url = 'https://jobs.lever.co/samplelane/10000000-0000-4000-8000-000000000001'
  const posting = parseJobSource(resolveJobSource(url), fixture('lever-posting.json'), url)
  same(posting.found, true)
  same(posting.title, 'Office Coordinator')
  same(posting.employmentType, 'Full-time')
  same(posting.workMode, 'Hybrid')
  same(posting.location, 'Dublin, Ireland')
  same(posting.hasCoverLetterField, null)
})

test('Ashby: picks the right job out of the board listing, reports a closed one', () => {
  const board = fixture('ashby-board.json')
  const id = JSON.parse(board).jobs[1].id
  const url = 'https://jobs.ashbyhq.com/sampleboard/' + id
  const posting = parseJobSource(resolveJobSource(url), board, url)
  same(posting.title, JSON.parse(board).jobs[1].title)
  const gone = 'https://jobs.ashbyhq.com/sampleboard/00000000-0000-0000-0000-000000000000'
  const missing = parseJobSource(resolveJobSource(gone), board, gone)
  same(missing.found, false)
  matches(missing.error, /not found/)
})

test('LinkedIn: title, company, location, description and employment type from the guest page', () => {
  const url = 'https://www.linkedin.com/jobs/view/4000000001/'
  const posting = parseJobSource(resolveJobSource(url), fixture('linkedin-guest.html'), url)
  same(posting.found, true)
  same(posting.title, 'Product Manager (Billing)')
  same(posting.company, 'Examplia')
  same(posting.location, 'Porto, Portugal')
  same(posting.employmentType, 'Contract')
  matches(posting.description, /^Location: Remote from within Europe/)
})

test('LinkedIn: a login wall is reported as not found, with a reason', () => {
  const url = 'https://www.linkedin.com/jobs/view/4000000001/'
  const posting = parseJobSource(resolveJobSource(url), '<html><body class="authwall">Sign in to view</body></html>', url)
  same(posting.found, false)
  matches(posting.error, /sign in/)
})

test('generic: reads a schema.org JobPosting inside @graph', () => {
  const url = 'https://example.com/careers/pm'
  const posting = parseJobSource(resolveJobSource(url), fixture('generic-jsonld.html'), url)
  same(posting.found, true)
  same(posting.company, 'Example Co')
  same(posting.workMode, 'Remote')
  same(posting.employmentType, 'Full-time')
  same(posting.location, 'Lisbon, PT')
  matches(posting.description, /- Own discovery and the roadmap/)
})

test('generic: an empty browser-rendered shell is not found', () => {
  const url = 'https://examplia.bamboohr.com/'
  const posting = parseJobSource({ source: 'generic', fetchUrl: url, key: '' }, '<html><head><title>BambooHR</title></head><body><div id="app"></div></body></html>', url)
  same(posting.found, false)
  ok(posting.error)
})

test('failedPosting, isFetchableUrl and normalizeWorkMode', () => {
  same(
    [failedPosting({ source: 'linkedin' }, 'u', 'HTTP 999').found, failedPosting({ source: 'linkedin' }, 'u', 'HTTP 999').error],
    [false, 'HTTP 999'],
  )
  same(isFetchableUrl('https://example.com/job'), true)
  same(isFetchableUrl('javascript:alert(1)'), false)
  same(isFetchableUrl(''), false)
  same(normalizeWorkMode('TELECOMMUTE'), 'Remote')
  same(normalizeWorkMode('hybrid'), 'Hybrid')
  same(normalizeWorkMode('onsite'), 'On-site')
})

test('fetchPostings asks each source for its own endpoint, and reports what it could not read', async () => {
  const asked: string[] = []
  const answers: Record<string, () => Response> = {
    'https://boards-api.greenhouse.io/v1/boards/sampleworks/jobs/8000000001?questions=true': () => new Response(fixture('greenhouse-job.json')),
    'https://example.com/gone': () => new Response('', { status: 404 }),
    'https://example.com/huge': () => new Response(new Uint8Array(5 * 1024 * 1024 + 1)),
    'https://example.com/says-huge': () => new Response('<p>short</p>', { headers: { 'content-length': String(5 * 1024 * 1024 + 1) } }),
  }
  const request = (async (input: string) => {
    asked.push(input)
    const answer = answers[input]
    if (!answer) throw new TypeError('network down')
    return answer()
  }) as unknown as typeof fetch
  const read = async (...urls: unknown[]) => (await fetchPostings(urls, request)).map((posting) => [posting.source, posting.found, posting.error])
  same(await read(' https://job-boards.greenhouse.io/sampleworks/jobs/8000000001 ', 'https://example.com/gone', 'file:///etc/passwd'), [
    ['greenhouse', true, ''], ['generic', false, 'HTTP 404'], ['generic', false, 'not a valid http(s) URL'],
  ])
  same(asked.length, 2)
  same(await read('https://example.com/huge', 'https://example.com/down', null, 'https://example.com/a-fourth'), [
    ['generic', false, 'the page is too large'], ['generic', false, 'network down'], ['generic', false, 'not a valid http(s) URL'],
  ])
  same(await read('https://example.com/says-huge'), [['generic', false, 'the page is too large']])
  await expect(fetchPostings([], request)).rejects.toMatchObject({ status: 422 })
  await expect(fetchPostings('https://example.com', request)).rejects.toMatchObject({ status: 422 })
})
