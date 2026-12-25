/**
 * Drafting answers and letters with an AI model.
 *
 * The app picks the context (which evidence, which past answers) and sends the
 * pieces; this turns them into one prompt and asks for every answer in one
 * call, so a click on "generate" is exactly one request however many questions
 * it covers.
 *
 * Three ways, cheapest first (see docs/ai-generation.md):
 *   1. no model: `buildPrompt` answers the prompt to copy into any assistant
 *   2. gemini: a Google AI Studio key, free and with no billing account.
 *      Google may use what the free tier is sent to improve its models
 *   3. anthropic: a console.anthropic.com key, billed per token
 * With no key set, asking a model is an error that points at the first way.
 */
import { ApiError } from '@lndrstrll/pomuku-server'

export interface ModelSettings {
  /** 'gemini' or 'anthropic'; empty for whichever has a key, the free one first. */
  provider?: string
  geminiKey?: string
  geminiModel?: string
  anthropicKey?: string
  anthropicModel?: string
}

const DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001'
const ANTHROPIC_API_VERSION = '2023-06-01'
/** Google's free tier is Flash-only and its model names change often; GEMINI_MODEL overrides this one. */
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const ANSWERS_MAX_TOKENS = 1536
/** Reading a form lists every question as JSON, and newer Flash models think out of the same budget. */
const COMPLETE_MAX_TOKENS = 8192

export interface Image { mimeType: string; data: string }
interface Example { question: string; answer: string }
export interface Question { text: string; hint?: string; fewShot?: Example[] }
interface Evidence { oneLine?: { en?: string }; paragraph?: { en?: string }; metrics?: string[] }
export interface Prompt { system: string; user: string }

// --- the prompt ---------------------------------------------------------------

export function systemPrompt(voice: string, profile: unknown, cv: string): string {
  return [
    'You are drafting answers to job application questions on behalf of the candidate described below. ' +
      'Answer only from the facts given — never invent an employer, number, date or credential that is not present in the profile, ' +
      'CV or evidence you are given for a specific question.',
    'If a question asks for a personal fact (salary expectation, where the candidate lives, visa or ' +
      'work permit, notice period, availability date) and that fact cannot be derived from the profile ' +
      'or CV, answer it with an empty string "" instead of guessing.',
    voice && `Voice and style rules (follow exactly):\n${voice}`,
    `Structured profile facts (JSON):\n${JSON.stringify(profile || {})}`,
    cv && `Full CV text:\n${cv}`,
  ].filter(Boolean).join('\n\n')
}

export function evidenceText(item: Evidence): string {
  const line = item.oneLine?.en ?? ''
  const paragraph = item.paragraph?.en ?? ''
  const metrics = (item.metrics ?? []).join('; ')
  return [`- ${line || paragraph}`, line && paragraph && `  ${paragraph}`, metrics && `  metrics: ${metrics}`].filter(Boolean).join('\n')
}

export function questionText(question: Question, index: number): string {
  const lines = [`${index + 1}. ${question.text}`]
  if (question.hint) lines.push(`   (${question.hint})`)
  if (question.fewShot?.length) {
    lines.push('   Similar past answers (reference for tone/consistency — adapt, do not copy verbatim):')
    for (const pair of question.fewShot) lines.push(`   - Q: ${pair.question}`, `     A: ${pair.answer}`)
  }
  return lines.join('\n')
}

export function userPrompt(jd: string, questions: Question[], evidence: Evidence[]): string {
  return [
    `Job description:\n${jd || '(not provided)'}`,
    evidence.length > 0 && `Relevant proof points to draw on where they fit:\n${evidence.map(evidenceText).join('\n')}`,
    `Answer each of the following application questions:\n${questions.map(questionText).join('\n')}`,
    `Respond with ONLY a JSON object of the exact form {"answers": [...]} — exactly ${questions.length} string${questions.length === 1 ? '' : 's'}` +
      ', one per question above, in the same order. No markdown code fences, no commentary outside the JSON.',
  ].filter(Boolean).join('\n\n')
}

type Input = Record<string, unknown>

const questionsOf = (input: Input): Question[] => {
  const questions = input.questions
  if (!Array.isArray(questions) || !questions.length) throw new ApiError(422, 'at least one question is required')
  return questions as Question[]
}

/** The assembled prompt, with no model called: what the copy-the-prompt way shows. */
export function buildPrompt(input: Input): Prompt {
  const questions = questionsOf(input)
  return {
    system: systemPrompt(String(input.voice ?? ''), input.profile, String(input.cv ?? '')),
    user: userPrompt(String(input.jd ?? ''), questions, Array.isArray(input.evidence) ? (input.evidence as Evidence[]) : []),
  }
}

/** The answers in a model's reply, which may come wrapped in a code fence whatever it was told. */
export function parseAnswers(reply: string, expected: number): string[] {
  const text = reply.trim()
  const cleaned = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)?.[1] ?? text
  let parsed: { answers?: unknown } | null
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new ApiError(502, `the model did not return valid JSON: ${cleaned.slice(0, 200)}`)
  }
  if (!Array.isArray(parsed?.answers)) throw new ApiError(502, `the model's reply has no "answers" list: ${cleaned.slice(0, 200)}`)
  if (parsed.answers.length !== expected) throw new ApiError(502, `the model returned ${parsed.answers.length} answer(s), expected ${expected}`)
  return parsed.answers.map(String)
}

// --- the images -----------------------------------------------------------------

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_IMAGES = 8
/** Per image, in base64 characters: about 5 MB decoded, Anthropic's own limit. The app sends far smaller ones. */
const MAX_IMAGE_CHARS = 6_800_000

export function imagesOf(images: unknown): Image[] {
  if (images === undefined || images === null) return []
  if (!Array.isArray(images)) throw new ApiError(422, 'images must be a list')
  if (images.length > MAX_IMAGES) throw new ApiError(422, `at most ${MAX_IMAGES} images per request`)
  return images.map((image, i) => {
    const mimeType = String(image?.mimeType ?? '').toLowerCase()
    const data = String(image?.data ?? '')
    if (!IMAGE_TYPES.includes(mimeType)) throw new ApiError(422, `image ${i + 1}: unsupported type ${mimeType}`)
    if (data.length > MAX_IMAGE_CHARS) throw new ApiError(422, `image ${i + 1} is too large`)
    if (!/^[A-Za-z0-9+/]+=*$/.test(data)) throw new ApiError(422, `image ${i + 1}: data must be base64`)
    return { mimeType, data }
  })
}

// --- the models -----------------------------------------------------------------

interface Ask { prompt: Prompt; images: Image[]; json: boolean; maxTokens: number }

export function chooseProvider(settings: ModelSettings): 'gemini' | 'anthropic' | null {
  const named = settings.provider?.trim().toLowerCase()
  if (named === 'gemini' || named === 'anthropic') return named
  return settings.geminiKey ? 'gemini' : settings.anthropicKey ? 'anthropic' : null
}

async function send(name: string, url: string, headers: Record<string, string>, body: unknown, request: typeof fetch): Promise<Response> {
  const answer = await request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }).catch(() => null)
  if (!answer) throw new ApiError(502, `${name} could not be reached`)
  if (answer.status === 429 || answer.status === 503 || answer.status === 529) {
    throw new ApiError(503, `${name} is busy or its limit was reached (HTTP ${answer.status}); try again in a minute, or copy the prompt`)
  }
  return answer
}

async function askGemini({ prompt, images, json, maxTokens }: Ask, settings: ModelSettings, request: typeof fetch): Promise<string> {
  if (!settings.geminiKey) throw new ApiError(503, 'the provider is set to gemini, but GEMINI_API_KEY is not set')
  const model = settings.geminiModel || DEFAULT_GEMINI_MODEL
  // the key travels in a header, never in the address
  const answer = await send('Gemini', `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': settings.geminiKey }, {
    systemInstruction: { parts: [{ text: prompt.system }] },
    contents: [{ role: 'user', parts: [...images.map(({ mimeType, data }) => ({ inline_data: { mime_type: mimeType, data } })), { text: prompt.user }] }],
    generationConfig: { maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
  }, request)
  if (answer.status === 404) throw new ApiError(502, `Gemini model "${model}" not found: free-tier names change, so set GEMINI_MODEL to a current Flash model`)
  if (!answer.ok) throw new ApiError(502, `Gemini answered HTTP ${answer.status}: ${(await answer.text()).slice(0, 300)}`)
  const reply = (await answer.json()) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string }[] } }[] }
  const candidate = reply.candidates?.[0]
  if (candidate?.finishReason === 'MAX_TOKENS') throw new ApiError(502, CUT_OFF)
  return (candidate?.content?.parts ?? []).map((part) => part.text ?? '').join('')
}

async function askAnthropic({ prompt, images, maxTokens }: Ask, settings: ModelSettings, request: typeof fetch): Promise<string> {
  if (!settings.anthropicKey) throw new ApiError(503, 'the provider is set to anthropic, but ANTHROPIC_API_KEY is not set')
  const answer = await send('Anthropic', 'https://api.anthropic.com/v1/messages', { 'x-api-key': settings.anthropicKey, 'anthropic-version': ANTHROPIC_API_VERSION }, {
    model: settings.anthropicModel || DEFAULT_ANTHROPIC_MODEL,
    max_tokens: maxTokens,
    system: prompt.system,
    messages: [{
      role: 'user',
      content: images.length
        ? [...images.map(({ mimeType, data }) => ({ type: 'image', source: { type: 'base64', media_type: mimeType, data } })), { type: 'text', text: prompt.user }]
        : prompt.user,
    }],
  }, request)
  if (!answer.ok) throw new ApiError(502, `Anthropic answered HTTP ${answer.status}: ${(await answer.text()).slice(0, 300)}`)
  const reply = (await answer.json()) as { stop_reason?: string; content?: { text?: string }[] }
  if (reply.stop_reason === 'max_tokens') throw new ApiError(502, CUT_OFF)
  return (reply.content ?? []).map((part) => part.text ?? '').join('')
}

const CUT_OFF = 'the AI reply was cut off before it finished; try fewer questions or screenshots at a time'

async function askModel(ask: Ask, settings: ModelSettings, request: typeof fetch): Promise<string> {
  const provider = chooseProvider(settings)
  if (!provider) {
    throw new ApiError(503, 'no AI model is set up: copy the prompt instead, which needs no key, or set GEMINI_API_KEY, a free Google AI Studio key')
  }
  const text = await (provider === 'gemini' ? askGemini : askAnthropic)(ask, settings, request)
  if (!text) throw new ApiError(502, 'the AI model answered with no text')
  return text
}

/** Every question answered, in order, in one call. */
export async function answerQuestions(input: Input, settings: ModelSettings, request: typeof fetch): Promise<string[]> {
  const prompt = buildPrompt(input)
  return parseAnswers(await askModel({ prompt, images: [], json: true, maxTokens: ANSWERS_MAX_TOKENS }, settings, request), questionsOf(input).length)
}

/**
 * One call with a prompt the app wrote itself, answering the raw reply: for
 * reading a posting's fields or a form's questions, whose replies have shapes
 * of their own and may come from screenshots.
 */
export async function complete(input: Input, settings: ModelSettings, request: typeof fetch): Promise<string> {
  if (typeof input.user !== 'string' || !input.user.trim()) throw new ApiError(422, 'a prompt is required')
  const prompt = { system: String(input.system ?? ''), user: input.user }
  return askModel({ prompt, images: imagesOf(input.images), json: input.json !== false, maxTokens: COMPLETE_MAX_TOKENS }, settings, request)
}
