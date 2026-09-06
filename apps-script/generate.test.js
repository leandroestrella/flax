/**
 * Unit tests for the pure prompt-assembly logic (node --test). The actual
 * Anthropic call (`callAnthropic_`) is the one impure piece and isn't
 * exercised here — same split as auth.js/files.js.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const { buildSystemPrompt_, buildUserPrompt_, formatEvidence_, formatQuestion_, parseAnswers_ } = require('./generate.js')

test('buildSystemPrompt_ includes voice verbatim, profile as JSON, and the CV text', () => {
  const prompt = buildSystemPrompt_('- be direct', { noticePeriod: '30 days' }, '# CV\nSenior PM')
  assert.match(prompt, /be direct/)
  assert.match(prompt, /"noticePeriod":"30 days"|"noticePeriod": ?"30 days"/)
  assert.match(prompt, /Senior PM/)
})

test('buildSystemPrompt_ tolerates missing voice/cv', () => {
  const prompt = buildSystemPrompt_('', {}, '')
  assert.equal(typeof prompt, 'string')
  assert.ok(prompt.length > 0)
})

test('formatEvidence_ prefers oneLine, falls back to paragraph, includes metrics', () => {
  const withOneLine = formatEvidence_({
    oneLine: { en: 'Cut costs 38%.' },
    paragraph: { en: 'Long story.' },
    metrics: ['38% saved'],
  })
  assert.match(withOneLine, /Cut costs 38%/)
  assert.match(withOneLine, /Long story/)
  assert.match(withOneLine, /38% saved/)

  const paragraphOnly = formatEvidence_({ oneLine: { en: '' }, paragraph: { en: 'Only a paragraph.' }, metrics: [] })
  assert.match(paragraphOnly, /Only a paragraph/)
})

test('formatQuestion_ numbers the question and includes few-shot examples when present', () => {
  const withFewShot = formatQuestion_(
    { text: 'What is your notice period?', fewShot: [{ question: 'When can you start?', answer: '30 days' }] },
    0,
  )
  assert.match(withFewShot, /^1\. What is your notice period\?/)
  assert.match(withFewShot, /Q: When can you start\?/)
  assert.match(withFewShot, /A: 30 days/)

  const withoutFewShot = formatQuestion_({ text: 'Do you have a driving license?', fewShot: [] }, 2)
  assert.match(withoutFewShot, /^3\. Do you have a driving license\?/)
  assert.doesNotMatch(withoutFewShot, /Similar past answers/)
})

test('buildUserPrompt_ includes the JD, evidence, every question, and a strict JSON instruction', () => {
  const prompt = buildUserPrompt_(
    'We need a PM.',
    [{ text: 'Notice period?', fewShot: [] }, { text: 'Salary?', fewShot: [] }],
    [{ oneLine: { en: 'Grew revenue.' }, paragraph: { en: '' }, metrics: [] }],
  )
  assert.match(prompt, /We need a PM\./)
  assert.match(prompt, /Grew revenue\./)
  assert.match(prompt, /1\. Notice period\?/)
  assert.match(prompt, /2\. Salary\?/)
  assert.match(prompt, /exactly 2 strings/)
  assert.match(prompt, /\{"answers": \[\.\.\.\]\}/)
})

test('buildUserPrompt_ singularizes "string" for exactly one question', () => {
  const prompt = buildUserPrompt_('JD', [{ text: 'Only question?', fewShot: [] }], [])
  assert.match(prompt, /exactly 1 string,/)
})

test('parseAnswers_ parses a clean JSON object', () => {
  assert.deepEqual(parseAnswers_('{"answers": ["a", "b"]}', 2), ['a', 'b'])
})

test('parseAnswers_ strips a markdown code fence around the JSON', () => {
  assert.deepEqual(parseAnswers_('```json\n{"answers": ["a"]}\n```', 1), ['a'])
})

test('parseAnswers_ throws on invalid JSON', () => {
  assert.throws(() => parseAnswers_('not json', 1), /valid JSON/)
})

test('parseAnswers_ throws when the answers array is missing', () => {
  assert.throws(() => parseAnswers_('{"foo": "bar"}', 1), /answers/)
})

test('parseAnswers_ throws when the answer count does not match', () => {
  assert.throws(() => parseAnswers_('{"answers": ["a"]}', 2), /expected 2/)
})
