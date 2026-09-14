/**
 * Flax — AI answer generation.
 *
 * Prompt assembly is pure logic (testable in Node, no UrlFetchApp); the
 * actual Anthropic call is the one impure piece, kept in Code.js's style of
 * "thin glue, pure decisions elsewhere" (see auth.js, files.js).
 *
 * The client does the context *picking* (which evidence, which past Q&A as
 * few-shot — see web/src/lib/evidenceMatch.ts and questionBank.ts's
 * `topMatches`) and sends the already-assembled pieces here; this file only
 * turns them into a prompt and asks the model to answer every question in
 * one call, not one call per question — each "Generate" click is exactly one
 * billed request regardless of how many questions are in it.
 *
 * THREE WAYS TO ANSWER, cheapest first (see docs/ai-generation.md):
 *
 *  1. **manual** — `buildPrompt` returns the assembled prompt and calls no
 *     model at all, so it needs no API key, no billing and no provider
 *     account. The app shows the prompt to copy into whatever assistant the
 *     user already pays for, and parses the reply pasted back. Free.
 *  2. **gemini** — Google AI Studio's free tier: an API key with no credit
 *     card and no billing account attached. Free-tier inputs and outputs may
 *     be used by Google to improve their models, which is a real
 *     consideration for CV/salary/contact data — the docs spell this out.
 *  3. **anthropic** — a console.anthropic.com key, billed per token on its
 *     own account, separate from any claude.ai subscription.
 *
 * `generate` picks the provider from `GENERATE_PROVIDER`, or infers it from
 * whichever key is present. With no key configured at all it throws a clear
 * error pointing at manual mode — nothing here is ever charged silently.
 *
 * Loaded by both Apps Script (globals) and Node (guarded module.exports).
 */

var DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001'
var ANTHROPIC_API_VERSION = '2023-06-01'
var MAX_OUTPUT_TOKENS = 1536
/**
 * The `complete` action's budget. Extraction replies list every question of
 * a form (or every field of a posting) as JSON, and newer Flash models spend
 * part of the output budget on thinking, so 1536 could cut a long form's
 * reply off mid-array.
 */
var COMPLETE_MAX_OUTPUT_TOKENS = 8192

/**
 * Free-tier-eligible Flash model. Google's free tier is Flash-only and its
 * model ids move faster than this file does: 2.0 Flash was shut down in June
 * 2026, and 2.5 Flash Lite — the previous default here — 404s for free-tier
 * keys even though the docs still list it as stable. Verified working
 * 2026-09-07. `GEMINI_MODEL` in Script Properties overrides this, and a 404
 * from the API says so explicitly; the current free-tier list is per-account
 * at aistudio.google.com/rate-limit.
 */
var DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

/**
 * The system prompt: voice rules verbatim, then the structured profile and
 * the CV text as background facts the model should draw on but never invent
 * beyond.
 * @param {string} voice voice.md, injected verbatim
 * @param {Object} profile profile.json (structured facts — visa, notice period, etc.)
 * @param {string} cv the CV text for the application's language
 * @return {string}
 */
function buildSystemPrompt_(voice, profile, cv) {
  var parts = []
  parts.push(
    'You are drafting answers to job application questions on behalf of the ' +
      "candidate described below. Answer only from the facts given — never invent " +
      'an employer, number, date or credential that is not present in the profile, ' +
      'CV or evidence you are given for a specific question.',
  )
  parts.push(
    'If a question asks for a personal fact (salary expectation, where the candidate lives, visa or ' +
      'work permit, notice period, availability date) and that fact cannot be derived from the profile ' +
      'or CV, answer it with an empty string "" instead of guessing.',
  )
  if (voice) parts.push('Voice and style rules (follow exactly):\n' + voice)
  parts.push('Structured profile facts (JSON):\n' + JSON.stringify(profile || {}))
  if (cv) parts.push('Full CV text:\n' + cv)
  return parts.join('\n\n')
}

/**
 * One evidence block as prompt text.
 * @param {{oneLine: {en: string}, paragraph: {en: string}, metrics: Array<string>}} item
 * @return {string}
 */
function formatEvidence_(item) {
  var line = (item.oneLine && item.oneLine.en) || ''
  var paragraph = (item.paragraph && item.paragraph.en) || ''
  var metrics = (item.metrics || []).join('; ')
  return ['- ' + (line || paragraph), paragraph && line ? '  ' + paragraph : '', metrics ? '  metrics: ' + metrics : '']
    .filter(Boolean)
    .join('\n')
}

/**
 * One question's block, its few-shot examples (past answers to similar
 * questions, already picked client-side — see `topMatches`) included as
 * reference for tone/consistency, not to be copied verbatim.
 * @param {{text: string, hint: string=, fewShot: Array<{question: string, answer: string}>}} question
 *   `hint` is the answer shape the form expects, e.g. 'answer exactly "Yes" or "No"'
 * @param {number} index 0-based position, for the numbered list
 * @return {string}
 */
function formatQuestion_(question, index) {
  var lines = [(index + 1) + '. ' + question.text]
  if (question.hint) lines.push('   (' + question.hint + ')')
  var fewShot = question.fewShot || []
  if (fewShot.length) {
    lines.push('   Similar past answers (reference for tone/consistency — adapt, do not copy verbatim):')
    fewShot.forEach(function (pair) {
      lines.push('   - Q: ' + pair.question)
      lines.push('     A: ' + pair.answer)
    })
  }
  return lines.join('\n')
}

/**
 * The user message: the job description, the picked evidence, then every
 * question to answer, closing with a strict JSON-only response instruction
 * so `parseAnswers_` can parse it reliably.
 * @param {string} jd the pasted job description
 * @param {Array<{text: string, fewShot: Array<{question: string, answer: string}>}>} questions
 * @param {Array<Object>} evidence already-picked evidence items (see pickEvidence)
 * @return {string}
 */
function buildUserPrompt_(jd, questions, evidence) {
  var parts = []
  parts.push('Job description:\n' + (jd || '(not provided)'))
  if (evidence && evidence.length) {
    parts.push('Relevant proof points to draw on where they fit:\n' + evidence.map(formatEvidence_).join('\n'))
  }
  parts.push('Answer each of the following application questions:\n' + questions.map(formatQuestion_).join('\n'))
  parts.push(
    'Respond with ONLY a JSON object of the exact form {"answers": [...]} — exactly ' +
      questions.length +
      ' string' +
      (questions.length === 1 ? '' : 's') +
      ', one per question above, in the same order. No markdown code fences, no commentary outside the JSON.',
  )
  return parts.join('\n\n')
}

/**
 * Parses the model's response into an answers array, tolerating a stray
 * markdown code fence around the JSON (models do this despite instructions
 * not to).
 * @param {string} text raw model output
 * @param {number} expectedCount
 * @return {Array<string>}
 */
function parseAnswers_(text, expectedCount) {
  var cleaned = String(text || '').trim()
  var fenced = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fenced) cleaned = fenced[1]

  var parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch (err) {
    throw new Error('Model did not return valid JSON: ' + cleaned.slice(0, 200))
  }
  if (!parsed || !Array.isArray(parsed.answers)) {
    throw new Error('Model response missing an "answers" array: ' + cleaned.slice(0, 200))
  }
  if (parsed.answers.length !== expectedCount) {
    throw new Error(
      'Model returned ' + parsed.answers.length + ' answer(s), expected ' + expectedCount,
    )
  }
  return parsed.answers.map(function (a) {
    return String(a)
  })
}

/**
 * Decides which provider `generate` should call: `GENERATE_PROVIDER` when
 * set, otherwise whichever key exists (preferring the free one). Pure, so
 * the precedence is unit-tested rather than inferred from Script Properties.
 * @param {string} configured the GENERATE_PROVIDER property ('' when unset)
 * @param {boolean} hasGeminiKey
 * @param {boolean} hasAnthropicKey
 * @return {string} 'gemini' | 'anthropic' | 'none'
 */
function chooseProvider(configured, hasGeminiKey, hasAnthropicKey) {
  var name = String(configured || '').trim().toLowerCase()
  if (name === 'gemini') return 'gemini'
  if (name === 'anthropic') return 'anthropic'
  if (hasGeminiKey) return 'gemini'
  if (hasAnthropicKey) return 'anthropic'
  return 'none'
}

/**
 * @typedef {Object} AiTransport
 * @property {string} name matches a `chooseProvider` result — how `callModel_` looks it up
 * @property {function(GoogleAppsScript.Properties.Properties): boolean} isConfigured
 *   whether this transport's key is present, for `chooseProvider`'s fallback
 * @property {function(GoogleAppsScript.Properties.Properties, string, string, ModelOptions=): string} call
 *   makes the request and returns the model's raw text
 */

/**
 * @typedef {Object} ModelOptions
 * @property {Array<{mimeType: string, data: string}>=} images base64 images sent alongside the user text
 * @property {boolean=} json ask for a JSON-only response where the provider supports it (default true)
 * @property {number=} maxOutputTokens defaults to MAX_OUTPUT_TOKENS
 */

/** @type {AiTransport} */
var GEMINI_TRANSPORT = {
  name: 'gemini',
  isConfigured: function (props) {
    return !!props.getProperty('GEMINI_API_KEY')
  },
  call: function (props, system, user, options) {
    var apiKey = props.getProperty('GEMINI_API_KEY')
    if (!apiKey) throw new Error('GENERATE_PROVIDER is "gemini" but GEMINI_API_KEY is not set in Script Properties.')
    return callGemini_(apiKey, system, user, options || {})
  },
}

/** @type {AiTransport} */
var ANTHROPIC_TRANSPORT = {
  name: 'anthropic',
  isConfigured: function (props) {
    return !!props.getProperty('ANTHROPIC_API_KEY')
  },
  call: function (props, system, user, options) {
    var apiKey = props.getProperty('ANTHROPIC_API_KEY')
    if (!apiKey) throw new Error('GENERATE_PROVIDER is "anthropic" but ANTHROPIC_API_KEY is not set in Script Properties.')
    return callAnthropic_(apiKey, system, user, options || {})
  },
}

// Order is `chooseProvider`'s fallback preference: free transport first. A
// future transport is one more entry here, not another callModel_ branch.
var TRANSPORTS = [GEMINI_TRANSPORT, ANTHROPIC_TRANSPORT]

/**
 * @param {string} name a `chooseProvider` result
 * @return {?AiTransport}
 */
function findTransport_(name) {
  for (var i = 0; i < TRANSPORTS.length; i++) {
    if (TRANSPORTS[i].name === name) return TRANSPORTS[i]
  }
  return null
}

/**
 * Calls Google's Gemini API (free tier — an AI Studio key, no billing
 * account). Uses the `generateContent` endpoint: the Interactions API is
 * Google's newer recommendation, but `generateContent` is still documented
 * and its request/response shape is the stable, widely-used one.
 * @param {string} apiKey
 * @param {string} system
 * @param {string} user
 * @param {ModelOptions} options
 * @return {string} the model's raw text response
 */
function callGemini_(apiKey, system, user, options) {
  var model = PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent'

  // The key goes in a header, never the query string.
  var res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-goog-api-key': apiKey },
    payload: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: geminiUserParts_(user, options.images) }],
      generationConfig: jsonWanted_(options)
        ? { maxOutputTokens: options.maxOutputTokens || MAX_OUTPUT_TOKENS, responseMimeType: 'application/json' }
        : { maxOutputTokens: options.maxOutputTokens || MAX_OUTPUT_TOKENS },
    }),
    muteHttpExceptions: true,
  })
  var code = res.getResponseCode()
  if (code === 404) {
    throw new Error(
      'Gemini model "' + model + '" not found — free-tier model ids change; ' +
        'set GEMINI_MODEL in Script Properties to a current Flash model.',
    )
  }
  if (code !== 200) {
    throw new Error('Gemini API error (HTTP ' + code + '): ' + res.getContentText().slice(0, 300))
  }
  var body = JSON.parse(res.getContentText())
  var candidate = body.candidates && body.candidates[0]
  // A multi-part reply (rare, but possible with images) is concatenated rather than truncated to its first part.
  var text = ((candidate && candidate.content && candidate.content.parts) || [])
    .map(function (part) {
      return part.text || ''
    })
    .join('')
  if (candidate && candidate.finishReason === 'MAX_TOKENS') {
    throw new Error('The AI reply was cut off before it finished (output limit reached). Try fewer questions or screenshots at a time.')
  }
  if (!text) throw new Error('Gemini API returned no text content')
  return text
}

/**
 * Calls the Anthropic Messages API (paid — billed per token on its own account).
 * @param {string} apiKey
 * @param {string} system
 * @param {string} user
 * @param {ModelOptions} options
 * @return {string} the model's raw text response
 */
function callAnthropic_(apiKey, system, user, options) {
  var model = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_MODEL') || DEFAULT_ANTHROPIC_MODEL

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_API_VERSION },
    payload: JSON.stringify({
      model: model,
      max_tokens: options.maxOutputTokens || MAX_OUTPUT_TOKENS,
      system: system,
      messages: [{ role: 'user', content: anthropicUserContent_(user, options.images) }],
    }),
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) {
    throw new Error('Anthropic API error (HTTP ' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300))
  }
  var body = JSON.parse(res.getContentText())
  var text = body.content && body.content[0] && body.content[0].text
  if (!text) throw new Error('Anthropic API returned no text content')
  return text
}

/**
 * Routes to the configured provider's AiTransport. The only impure step in
 * the generate path. Adding a fourth provider means adding one AiTransport
 * to TRANSPORTS — this function does not grow.
 * @param {string} system
 * @param {string} user
 * @param {ModelOptions=} options
 * @return {string} the model's raw text response
 */
function callModel_(system, user, options) {
  var props = PropertiesService.getScriptProperties()
  var provider = chooseProvider(
    props.getProperty('GENERATE_PROVIDER'),
    GEMINI_TRANSPORT.isConfigured(props),
    ANTHROPIC_TRANSPORT.isConfigured(props),
  )
  var transport = findTransport_(provider)
  if (!transport) {
    throw new Error(
      'No AI provider configured. Either use the app\'s copy-the-prompt flow (needs no key at all), ' +
        'or set GEMINI_API_KEY in Script Properties — a Google AI Studio key, free and with no billing account.',
    )
  }
  return transport.call(props, system, user, options || {})
}

/** Image types both providers accept inline. */
var ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
var MAX_IMAGES = 8
/** Per image, base64 length — ~5MB decoded, Anthropic's inline limit (the client downscales well below it). */
var MAX_IMAGE_BASE64_CHARS = 6800000

/**
 * @param {ModelOptions} options
 * @return {boolean}
 */
function jsonWanted_(options) {
  return !options || options.json !== false
}

/**
 * Checks caller-supplied images before they reach a provider, so a bad one
 * fails with a clear message rather than an opaque API error.
 * @param {*} images
 * @return {Array<{mimeType: string, data: string}>}
 */
function validateImages_(images) {
  if (images === undefined || images === null) return []
  if (!Array.isArray(images)) throw new Error('images must be an array')
  if (images.length > MAX_IMAGES) throw new Error('At most ' + MAX_IMAGES + ' images per request')
  return images.map(function (image, i) {
    var mimeType = image && String(image.mimeType || '').toLowerCase()
    var data = image && String(image.data || '')
    if (ALLOWED_IMAGE_TYPES.indexOf(mimeType) === -1) throw new Error('Image ' + (i + 1) + ': unsupported type ' + mimeType)
    if (!data || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw new Error('Image ' + (i + 1) + ': data must be base64')
    if (data.length > MAX_IMAGE_BASE64_CHARS) throw new Error('Image ' + (i + 1) + ' is too large')
    return { mimeType: mimeType, data: data }
  })
}

/**
 * @param {string} user
 * @param {Array<{mimeType: string, data: string}>=} images
 * @return {Array<Object>} Gemini `parts`: the images first, then the text that refers to them
 */
function geminiUserParts_(user, images) {
  return (images || [])
    .map(function (image) {
      return { inline_data: { mime_type: image.mimeType, data: image.data } }
    })
    .concat([{ text: user }])
}

/**
 * @param {string} user
 * @param {Array<{mimeType: string, data: string}>=} images
 * @return {string|Array<Object>} Anthropic message content — a plain string when there are no images
 */
function anthropicUserContent_(user, images) {
  if (!images || !images.length) return user
  return images
    .map(function (image) {
      return { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.data } }
    })
    .concat([{ type: 'text', text: user }])
}

/**
 * A single model call with a caller-assembled prompt, returning the raw text
 * unparsed. For tasks whose answer isn't "one string per question" — the
 * guided flow's extraction steps, which return a JSON object or array of
 * their own shape and may carry screenshots. Forcing those through
 * `generateAnswers_` is what made a pasted form with 15 questions fail with
 * "Model returned 15 answer(s), expected 1": the model, shown many
 * questions, answered each one instead of returning one JSON string.
 * @param {{system: string, user: string, images: Array=, json: boolean=}} input
 * @return {string}
 */
function completeRaw_(input) {
  if (!input || typeof input.user !== 'string' || !input.user.trim()) throw new Error('A prompt is required')
  var images = validateImages_(input.images)
  return callModel_(String(input.system || ''), input.user, {
    images: images,
    json: input.json !== false,
    maxOutputTokens: COMPLETE_MAX_OUTPUT_TOKENS,
  })
}

/**
 * The glue: assemble the prompt from an already-context-picked request body
 * and return the parsed answers.
 * @param {Object} input `{ jd, voice, profile, cv, evidence, questions }` — see
 *   web/src/api/client.ts's `generateAnswers` for the exact shape sent by the SPA.
 * @return {Array<string>}
 */
function generateAnswers_(input) {
  var prompt = buildPrompt_(input)
  var raw = callModel_(prompt.system, prompt.user)
  return parseAnswers_(raw, input.questions.length)
}

/**
 * Assembles the prompt and stops there — no model call, so no key, no
 * provider account and no cost. This is what manual mode serves: the app
 * shows the result to copy into whatever assistant the user already has.
 * @param {Object} input same shape as generateAnswers_
 * @return {{system: string, user: string}}
 */
function buildPrompt_(input) {
  if (!input || !Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('At least one question is required')
  }
  return {
    system: buildSystemPrompt_(input.voice || '', input.profile || {}, input.cv || ''),
    user: buildUserPrompt_(input.jd || '', input.questions, input.evidence || []),
  }
}

// Node-only export (skipped in Apps Script, where `module` is undefined).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    buildSystemPrompt_: buildSystemPrompt_,
    buildUserPrompt_: buildUserPrompt_,
    buildPrompt_: buildPrompt_,
    chooseProvider: chooseProvider,
    findTransport_: findTransport_,
    GEMINI_TRANSPORT: GEMINI_TRANSPORT,
    ANTHROPIC_TRANSPORT: ANTHROPIC_TRANSPORT,
    TRANSPORTS: TRANSPORTS,
    formatEvidence_: formatEvidence_,
    formatQuestion_: formatQuestion_,
    parseAnswers_: parseAnswers_,
    validateImages_: validateImages_,
    geminiUserParts_: geminiUserParts_,
    anthropicUserContent_: anthropicUserContent_,
    DEFAULT_ANTHROPIC_MODEL: DEFAULT_ANTHROPIC_MODEL,
    DEFAULT_GEMINI_MODEL: DEFAULT_GEMINI_MODEL,
  }
}
