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
 * COST: requires `ANTHROPIC_API_KEY` in Script Properties — a
 * console.anthropic.com API key with its own (pay-per-token) billing,
 * separate from a claude.ai subscription. Nothing in this file runs, and
 * nothing is ever charged, until that property is set. `ANTHROPIC_MODEL`
 * defaults to Haiku — Anthropic's cheapest current model — specifically to
 * keep a generation's cost minimal; override the property only deliberately.
 *
 * Loaded by both Apps Script (globals) and Node (guarded module.exports).
 */

var DEFAULT_ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001'
var ANTHROPIC_API_VERSION = '2023-06-01'
var ANTHROPIC_MAX_TOKENS = 1536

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
 * @param {{text: string, fewShot: Array<{question: string, answer: string}>}} question
 * @param {number} index 0-based position, for the numbered list
 * @return {string}
 */
function formatQuestion_(question, index) {
  var lines = [(index + 1) + '. ' + question.text]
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
 * Calls the Anthropic Messages API. The only impure function in this file.
 * @param {string} system
 * @param {string} user
 * @return {string} the model's raw text response
 */
function callAnthropic_(system, user) {
  var props = PropertiesService.getScriptProperties()
  var apiKey = props.getProperty('ANTHROPIC_API_KEY')
  if (!apiKey) {
    throw new Error(
      'AI generation is not configured yet — set ANTHROPIC_API_KEY in Script Properties ' +
        '(a console.anthropic.com API key; this is billed separately from a claude.ai subscription).',
    )
  }
  var model = props.getProperty('ANTHROPIC_MODEL') || DEFAULT_ANTHROPIC_MODEL

  var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_API_VERSION },
    payload: JSON.stringify({
      model: model,
      max_tokens: ANTHROPIC_MAX_TOKENS,
      system: system,
      messages: [{ role: 'user', content: user }],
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
 * The glue: assemble the prompt from an already-context-picked request body
 * and return the parsed answers.
 * @param {Object} input `{ jd, voice, profile, cv, evidence, questions }` — see
 *   web/src/api/client.ts's `generateAnswers` for the exact shape sent by the SPA.
 * @return {Array<string>}
 */
function generateAnswers_(input) {
  if (!input || !Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('At least one question is required')
  }
  var system = buildSystemPrompt_(input.voice || '', input.profile || {}, input.cv || '')
  var user = buildUserPrompt_(input.jd || '', input.questions, input.evidence || [])
  var raw = callAnthropic_(system, user)
  return parseAnswers_(raw, input.questions.length)
}

// Node-only export (skipped in Apps Script, where `module` is undefined).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    buildSystemPrompt_: buildSystemPrompt_,
    buildUserPrompt_: buildUserPrompt_,
    formatEvidence_: formatEvidence_,
    formatQuestion_: formatQuestion_,
    parseAnswers_: parseAnswers_,
    DEFAULT_ANTHROPIC_MODEL: DEFAULT_ANTHROPIC_MODEL,
  }
}
