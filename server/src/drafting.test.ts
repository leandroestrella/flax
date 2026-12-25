import { describe, expect, it } from 'vitest'
import { answerQuestions, buildPrompt, chooseProvider, complete, evidenceText, imagesOf, parseAnswers, questionText, systemPrompt, userPrompt } from './drafting.ts'

describe('the prompt', () => {
  it('has the voice word for word, the profile and the CV, and says not to guess', () => {
    const prompt = systemPrompt('- be direct', { noticePeriod: '30 days' }, '# CV\nSenior PM')
    for (const part of ['- be direct', '"noticePeriod":"30 days"', 'Senior PM', 'empty string "" instead of guessing']) expect(prompt).toContain(part)
    expect(systemPrompt('', undefined, '')).toContain('(JSON):\n{}')
  })

  it('writes evidence with its line, its paragraph and its metrics, whichever it has', () => {
    expect(evidenceText({ oneLine: { en: 'Cut costs 38%.' }, paragraph: { en: 'Long story.' }, metrics: ['38% saved'] })).toBe('- Cut costs 38%.\n  Long story.\n  metrics: 38% saved')
    expect(evidenceText({ oneLine: { en: '' }, paragraph: { en: 'Only a paragraph.' }, metrics: [] })).toBe('- Only a paragraph.')
  })

  it('numbers the questions, with the shape of the answer and past ones as examples', () => {
    expect(questionText({ text: 'Do you live in USA?', hint: 'answer exactly "Yes" or "No"', fewShot: [] }, 0)).toBe('1. Do you live in USA?\n   (answer exactly "Yes" or "No")')
    const withExample = questionText({ text: 'Notice?', fewShot: [{ question: 'When can you start?', answer: '30 days' }] }, 2)
    expect(withExample).toMatch(/^3\. Notice\?/)
    expect(withExample).toContain('Q: When can you start?\n     A: 30 days')
  })

  it('asks for exactly as many answers as there are questions', () => {
    const two = userPrompt('We need a PM.', [{ text: 'Notice period?' }, { text: 'Salary?' }], [{ oneLine: { en: 'Grew revenue.' } }])
    for (const part of ['We need a PM.', 'Grew revenue.', '1. Notice period?', '2. Salary?', 'exactly 2 strings,', '{"answers": [...]}']) expect(two).toContain(part)
    const one = userPrompt('', [{ text: 'Only question?' }], [])
    expect(one).toContain('(not provided)')
    expect(one).toContain('exactly 1 string,')
    expect(() => buildPrompt({})).toThrow('at least one question')
  })
})

it('reads the answers in a reply, fenced or not, and says what is wrong with one it cannot use', () => {
  expect(parseAnswers('{"answers": ["a", 2]}', 2)).toEqual(['a', '2'])
  expect(parseAnswers('```json\n{"answers": ["a"]}\n```', 1)).toEqual(['a'])
  expect(() => parseAnswers('not json', 1)).toThrow('valid JSON')
  expect(() => parseAnswers('null', 1)).toThrow('no "answers"')
  expect(() => parseAnswers('{"answers": ["a"]}', 2)).toThrow('expected 2')
})

it('takes images both providers accept, and nothing else', () => {
  expect(imagesOf(undefined)).toEqual([])
  expect(imagesOf([{ mimeType: 'IMAGE/PNG', data: 'iVBORw0KGgo=' }])).toEqual([{ mimeType: 'image/png', data: 'iVBORw0KGgo=' }])
  expect(() => imagesOf({})).toThrow('must be a list')
  expect(() => imagesOf([{ mimeType: 'application/pdf', data: 'AAAA' }])).toThrow('unsupported type')
  expect(() => imagesOf([{ mimeType: 'image/png', data: 'not base64!' }])).toThrow('base64')
  expect(() => imagesOf(Array(9).fill({ mimeType: 'image/png', data: 'AAAA' }))).toThrow('at most 8')
})

it('picks the provider named, or else whichever has a key, the free one first', () => {
  expect(chooseProvider({ provider: ' Anthropic ', geminiKey: 'k' })).toBe('anthropic')
  expect(chooseProvider({ geminiKey: 'k', anthropicKey: 'k' })).toBe('gemini')
  expect(chooseProvider({ provider: 'nonsense', anthropicKey: 'k' })).toBe('anthropic')
  expect(chooseProvider({})).toBeNull()
})

describe('asking a model', () => {
  const answering = (body: unknown, status = 200) => {
    const asked: { url: string; body: any }[] = []
    const request = (async (url: string, init: RequestInit) => {
      asked.push({ url, body: JSON.parse(String(init.body)) })
      return Response.json(body, { status })
    }) as unknown as typeof fetch
    return { asked, request }
  }
  const input = { questions: [{ text: 'q' }] }

  it('sends anthropic its own shape, images before the text', async () => {
    const { asked, request } = answering({ content: [{ type: 'text', text: 'read' }] })
    expect(await complete({ user: 'u', images: [{ mimeType: 'image/jpeg', data: 'AAAA' }] }, { anthropicKey: 'k' }, request)).toBe('read')
    expect(asked[0]!.body.messages[0].content).toEqual([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } }, { type: 'text', text: 'u' }])
    await complete({ user: 'plain' }, { anthropicKey: 'k', anthropicModel: 'another' }, request)
    expect(asked[1]!.body).toMatchObject({ model: 'another', messages: [{ content: 'plain' }] })
  })

  it('explains what went wrong in words a person can act on', async () => {
    const ask = (body: unknown, status?: number, settings = { geminiKey: 'k' } as object) => answerQuestions(input, settings, answering(body, status).request)
    await expect(ask({}, 200, {})).rejects.toMatchObject({ status: 503, message: expect.stringContaining('copy the prompt') })
    await expect(ask({}, 200, { provider: 'gemini' })).rejects.toThrow('GEMINI_API_KEY is not set')
    await expect(ask({}, 200, { provider: 'anthropic' })).rejects.toThrow('ANTHROPIC_API_KEY is not set')
    await expect(ask({}, 404)).rejects.toThrow('set GEMINI_MODEL')
    await expect(ask({}, 429)).rejects.toMatchObject({ status: 503 })
    await expect(ask({ candidates: [{ finishReason: 'MAX_TOKENS' }] })).rejects.toThrow('cut off')
    await expect(ask({ stop_reason: 'max_tokens', content: [] }, 200, { anthropicKey: 'k' })).rejects.toThrow('cut off')
    await expect(ask({ candidates: [] })).rejects.toThrow('no text')
    await expect(complete({ user: ' ' }, { geminiKey: 'k' }, answering({}).request)).rejects.toMatchObject({ status: 422 })
  })
})
