/**
 * Unit tests for the job posting adapters (node --test), run against real
 * responses captured from each source and trimmed (fixtures/). The fetch
 * itself (UrlFetchApp, in Code.js) isn't exercised here.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { decodeEntities, htmlToText, resolveJobSource, parseJobSource, failedPosting, isFetchableUrl, normalizeWorkMode } = require('./jobFetch.js')

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')

test('decodeEntities handles named, decimal and hex entities', () => {
  assert.equal(decodeEntities('Tom &amp; Jerry &#8217;s &#x2014; &nbsp;x'), 'Tom & Jerry ’s —  x'.replace(' ', ' '))
})

test('htmlToText keeps paragraphs and list items readable', () => {
  const text = htmlToText('<p>Intro</p><ul><li>One</li><li>Two</li></ul><script>var x</script><p>End<br>line</p>')
  assert.equal(text, 'Intro\n\n- One\n- Two\n\nEnd\nline')
})

test('resolveJobSource maps each known ATS URL to its public API', () => {
  assert.deepEqual(resolveJobSource('https://virtuozzo.bamboohr.com/careers/497'), {
    source: 'bamboohr',
    fetchUrl: 'https://virtuozzo.bamboohr.com/careers/497/detail',
    key: 'virtuozzo',
  })
  assert.equal(
    resolveJobSource('https://job-boards.greenhouse.io/gitlab/jobs/8556658002').fetchUrl,
    'https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/8556658002?questions=true',
  )
  assert.equal(
    resolveJobSource('https://boards.greenhouse.io/embed/job_app?for=gitlab&token=8556658002').fetchUrl,
    'https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/8556658002?questions=true',
  )
  assert.equal(
    resolveJobSource('https://jobs.lever.co/palantir/ac978161-6f46-4f6b-ad9e-a258e642751c/apply').fetchUrl,
    'https://api.lever.co/v0/postings/palantir/ac978161-6f46-4f6b-ad9e-a258e642751c',
  )
  assert.equal(
    resolveJobSource('https://jobs.eu.lever.co/acme/ac978161-6f46-4f6b-ad9e-a258e642751c').fetchUrl,
    'https://api.eu.lever.co/v0/postings/acme/ac978161-6f46-4f6b-ad9e-a258e642751c',
  )
  const ashby = resolveJobSource('https://jobs.ashbyhq.com/ashby/7458D4E9-da2e-47bd-98cb-adfda43d42b2/application')
  assert.equal(ashby.source, 'ashby')
  assert.equal(ashby.key, '7458d4e9-da2e-47bd-98cb-adfda43d42b2')
  assert.equal(
    resolveJobSource('https://www.linkedin.com/jobs/view/4460401606/').fetchUrl,
    'https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/4460401606',
  )
  assert.equal(resolveJobSource('https://it.linkedin.com/jobs/view/product-manager-at-virtuozzo-4460401606?trk=x').key, '4460401606')
  assert.equal(resolveJobSource('https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4460401606').key, '4460401606')
  assert.equal(resolveJobSource('https://example.com/careers/pm').source, 'generic')
})

test('BambooHR: description, location, contract type and the form\'s custom questions', () => {
  const url = 'https://virtuozzo.bamboohr.com/careers/497'
  const posting = parseJobSource(resolveJobSource(url), fixture('bamboohr-detail.json'), url)
  assert.equal(posting.found, true)
  assert.equal(posting.title, 'Product Manager (Core/Storage)')
  assert.equal(posting.company, 'Virtuozzo')
  assert.equal(posting.location, 'Belgrade, Serbia')
  assert.equal(posting.employmentType, 'Contractor')
  assert.match(posting.description, /Remote from within Europe/)
  assert.equal(posting.hasCoverLetterField, false)
  assert.deepEqual(
    posting.questions.map((q) => [q.type, q.required]),
    [
      ['short', true],
      ['yes_no', true],
    ],
  )
  assert.match(posting.questions[0].question, /expected salary range/)
})

test('Greenhouse: custom questions only (no name/email/resume/LinkedIn), cover letter field detected', () => {
  const url = 'https://job-boards.greenhouse.io/gitlab/jobs/8556658002'
  const posting = parseJobSource(resolveJobSource(url), fixture('greenhouse-job.json'), url)
  assert.equal(posting.found, true)
  assert.equal(posting.company, 'GitLab')
  assert.equal(posting.workMode, 'Remote')
  assert.doesNotMatch(posting.description, /&lt;|<div/)
  assert.equal(posting.hasCoverLetterField, true)
  const labels = posting.questions.map((q) => q.question)
  assert.ok(!labels.some((l) => /first name|email|resume|linkedin/i.test(l)), labels.join(' | '))
  assert.ok(labels.length > 0)
})

test('Lever: plain description plus its lists, commitment and workplace type', () => {
  const url = 'https://jobs.lever.co/palantir/ac978161-6f46-4f6b-ad9e-a258e642751c'
  const posting = parseJobSource(resolveJobSource(url), fixture('lever-posting.json'), url)
  assert.equal(posting.found, true)
  assert.equal(posting.title, 'Administrative Business Partner')
  assert.equal(posting.employmentType, 'Full-time')
  assert.equal(posting.workMode, 'Hybrid')
  assert.equal(posting.location, 'London, United Kingdom')
  assert.equal(posting.hasCoverLetterField, null)
})

test('Ashby: picks the right job out of the board listing, reports a closed one', () => {
  const board = fixture('ashby-board.json')
  const id = JSON.parse(board).jobs[1].id
  const url = 'https://jobs.ashbyhq.com/ashby/' + id
  const posting = parseJobSource(resolveJobSource(url), board, url)
  assert.equal(posting.title, JSON.parse(board).jobs[1].title)
  const gone = 'https://jobs.ashbyhq.com/ashby/00000000-0000-0000-0000-000000000000'
  const missing = parseJobSource(resolveJobSource(gone), board, gone)
  assert.equal(missing.found, false)
  assert.match(missing.error, /not found/)
})

test('LinkedIn: title, company, location, description and employment type from the guest page', () => {
  const url = 'https://www.linkedin.com/jobs/view/4460401606/'
  const posting = parseJobSource(resolveJobSource(url), fixture('linkedin-guest.html'), url)
  assert.equal(posting.found, true)
  assert.equal(posting.title, 'Product Manager (Core/Storage)')
  assert.equal(posting.company, 'Virtuozzo')
  assert.equal(posting.location, 'Belgrade, Serbia')
  assert.equal(posting.employmentType, 'Contract')
  assert.match(posting.description, /^Location: Remote from within Europe/)
})

test('LinkedIn: a login wall is reported as not found, with a reason', () => {
  const url = 'https://www.linkedin.com/jobs/view/4460401606/'
  const posting = parseJobSource(resolveJobSource(url), '<html><body class="authwall">Sign in to view</body></html>', url)
  assert.equal(posting.found, false)
  assert.match(posting.error, /sign in/)
})

test('generic: reads a schema.org JobPosting inside @graph', () => {
  const url = 'https://example.com/careers/pm'
  const posting = parseJobSource(resolveJobSource(url), fixture('generic-jsonld.html'), url)
  assert.equal(posting.found, true)
  assert.equal(posting.company, 'Example Co')
  assert.equal(posting.workMode, 'Remote')
  assert.equal(posting.employmentType, 'Full-time')
  assert.equal(posting.location, 'Lisbon, PT')
  assert.match(posting.description, /- Own discovery and the roadmap/)
})

test('generic: an empty browser-rendered shell is not found', () => {
  const url = 'https://virtuozzo.bamboohr.com/'
  const posting = parseJobSource({ source: 'generic', fetchUrl: url, key: '' }, '<html><head><title>BambooHR</title></head><body><div id="app"></div></body></html>', url)
  assert.equal(posting.found, false)
  assert.ok(posting.error)
})

test('failedPosting, isFetchableUrl and normalizeWorkMode', () => {
  assert.deepEqual(
    [failedPosting({ source: 'linkedin' }, 'u', 'HTTP 999').found, failedPosting({ source: 'linkedin' }, 'u', 'HTTP 999').error],
    [false, 'HTTP 999'],
  )
  assert.equal(isFetchableUrl('https://example.com/job'), true)
  assert.equal(isFetchableUrl('javascript:alert(1)'), false)
  assert.equal(isFetchableUrl(''), false)
  assert.equal(normalizeWorkMode('TELECOMMUTE'), 'Remote')
  assert.equal(normalizeWorkMode('hybrid'), 'Hybrid')
  assert.equal(normalizeWorkMode('onsite'), 'On-site')
})
