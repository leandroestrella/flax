/**
 * Unit tests for the pure prompt-assembly logic (node --test). The actual
 * Anthropic call (`callAnthropic_`) is the one impure piece and isn't
 * exercised here — same split as auth.js/files.js.
 */
const test = require('node:test')
const assert = require('node:assert/strict')
const {
  buildSystemPrompt_,
  buildUserPrompt_,
  buildPrompt_,
  chooseProvider,
  findTransport_,
  GEMINI_TRANSPORT,
  ANTHROPIC_TRANSPORT,
  TRANSPORTS,
  formatEvidence_,
  formatQuestion_,
  parseAnswers_,
  validateImages_,
  geminiUserParts_,
  anthropicUserContent_,
} = require('./generate.js')

/** A minimal PropertiesService.Properties fake — just enough for isConfigured/call to read from. */
function fakeProps(values) {
  return { getProperty: (key) => (Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null) }
}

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

test('buildPrompt_ returns both halves of the prompt without calling a model', () => {
  const prompt = buildPrompt_({
    jd: 'We need a PM.',
    voice: '- be direct',
    profile: { noticePeriod: '30 days' },
    cv: '# CV',
    evidence: [],
    questions: [{ text: 'Notice period?', fewShot: [] }],
  })
  assert.match(prompt.system, /be direct/)
  assert.match(prompt.user, /Notice period\?/)
})

test('buildPrompt_ requires at least one question', () => {
  assert.throws(() => buildPrompt_({ questions: [] }), /at least one question/i)
  assert.throws(() => buildPrompt_(null), /at least one question/i)
})

test('chooseProvider honours an explicit GENERATE_PROVIDER, case-insensitively', () => {
  assert.equal(chooseProvider('gemini', false, true), 'gemini')
  assert.equal(chooseProvider('Anthropic', true, false), 'anthropic')
  assert.equal(chooseProvider('  GEMINI  ', false, false), 'gemini')
})

test('chooseProvider falls back to whichever key exists, preferring the free one', () => {
  assert.equal(chooseProvider('', true, true), 'gemini')
  assert.equal(chooseProvider('', true, false), 'gemini')
  assert.equal(chooseProvider('', false, true), 'anthropic')
})

test('chooseProvider reports "none" when nothing is configured', () => {
  assert.equal(chooseProvider('', false, false), 'none')
  assert.equal(chooseProvider(null, false, false), 'none')
  assert.equal(chooseProvider('nonsense', false, false), 'none')
})

test('TRANSPORTS lists gemini before anthropic (chooseProvider\'s fallback order)', () => {
  assert.deepEqual(TRANSPORTS.map((t) => t.name), ['gemini', 'anthropic'])
})

test('findTransport_ looks up by chooseProvider\'s result, and returns null for "none"', () => {
  assert.equal(findTransport_('gemini'), GEMINI_TRANSPORT)
  assert.equal(findTransport_('anthropic'), ANTHROPIC_TRANSPORT)
  assert.equal(findTransport_('none'), null)
})

test('GEMINI_TRANSPORT.isConfigured reads GEMINI_API_KEY, not any other property', () => {
  assert.equal(GEMINI_TRANSPORT.isConfigured(fakeProps({ GEMINI_API_KEY: 'k' })), true)
  assert.equal(GEMINI_TRANSPORT.isConfigured(fakeProps({ ANTHROPIC_API_KEY: 'k' })), false)
  assert.equal(GEMINI_TRANSPORT.isConfigured(fakeProps({})), false)
})

test('ANTHROPIC_TRANSPORT.isConfigured reads ANTHROPIC_API_KEY, not any other property', () => {
  assert.equal(ANTHROPIC_TRANSPORT.isConfigured(fakeProps({ ANTHROPIC_API_KEY: 'k' })), true)
  assert.equal(ANTHROPIC_TRANSPORT.isConfigured(fakeProps({ GEMINI_API_KEY: 'k' })), false)
  assert.equal(ANTHROPIC_TRANSPORT.isConfigured(fakeProps({})), false)
})

test('each transport\'s call throws its existing error when its own key is missing', () => {
  assert.throws(() => GEMINI_TRANSPORT.call(fakeProps({}), 'sys', 'usr'), /GEMINI_API_KEY is not set/)
  assert.throws(() => ANTHROPIC_TRANSPORT.call(fakeProps({}), 'sys', 'usr'), /ANTHROPIC_API_KEY is not set/)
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

test('buildSystemPrompt_ tells the model not to guess personal facts', () => {
  assert.match(buildSystemPrompt_('', {}, ''), /empty string "" instead of guessing/)
})

test('formatQuestion_ adds the answer-shape hint when present', () => {
  assert.equal(formatQuestion_({ text: 'Do you live in USA?', hint: 'answer exactly "Yes" or "No"', fewShot: [] }, 0), '1. Do you live in USA?\n   (answer exactly "Yes" or "No")')
})

test('validateImages_ accepts base64 png/jpeg and rejects bad input', () => {
  assert.deepEqual(validateImages_(undefined), [])
  assert.deepEqual(validateImages_([{ mimeType: 'IMAGE/PNG', data: 'iVBORw0KGgo=' }]), [{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }])
  assert.throws(() => validateImages_({}), /must be an array/)
  assert.throws(() => validateImages_([{ mimeType: 'application/pdf', data: 'AAAA' }]), /unsupported type/)
  assert.throws(() => validateImages_([{ mimeType: 'image/png', data: 'not base64!' }]), /base64/)
  assert.throws(() => validateImages_(new Array(9).fill({ mimeType: 'image/png', data: 'AAAA' })), /At most 8/)
})

test('image parts: Gemini puts images before the text, Anthropic keeps a plain string without images', () => {
  const images = [{ mimeType: 'image/jpeg', data: 'AAAA' }]
  assert.deepEqual(geminiUserParts_('extract', images), [{ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } }, { text: 'extract' }])
  assert.deepEqual(geminiUserParts_('extract', []), [{ text: 'extract' }])
  assert.equal(anthropicUserContent_('extract', []), 'extract')
  assert.deepEqual(anthropicUserContent_('extract', images), [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
    { type: 'text', text: 'extract' },
  ])
})
