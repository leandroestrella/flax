/**
 * Parses a model reply pasted back in by hand (manual mode — the flow that
 * needs no API key at all: copy the prompt into whichever assistant you
 * already have, paste the reply here).
 *
 * Deliberately more forgiving than `apps-script/generate.js`'s
 * `parseAnswers_`, which parses a reply the backend requested itself and can
 * therefore insist on the exact shape it asked for. A human pasting out of a
 * chat window brings along code fences, a stray "Here you go:", or — for a
 * single question — just the prose answer with no JSON at all. Same rule as
 * the file-path check that lives in both `files.js` and `files.php`: the
 * strict copy stays strict, this one meets the paste where it is.
 */

/** Raised when a pasted reply can't be read as answers. */
export class PastedAnswersError extends Error {}

/**
 * Pulls the first `{...}` or `[...]` block out of surrounding prose/fences.
 * Exported for other manual/automatic paste-back parsers (see
 * `lib/guidedFlow.ts`) that need the same fence/prose tolerance but expect a
 * different JSON shape than `{"answers": [...]}`.
 */
export function extractJson(text: string): string | null {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.search(/[[{]/)
  if (start === -1) return null
  const opener = candidate[start]
  const closer = opener === '[' ? ']' : '}'
  const end = candidate.lastIndexOf(closer)
  return end > start ? candidate.slice(start, end + 1) : null
}

function asStringArray(value: unknown): string[] | null {
  if (Array.isArray(value)) return value.map((v) => String(v))
  if (value && typeof value === 'object' && Array.isArray((value as { answers?: unknown }).answers)) {
    return ((value as { answers: unknown[] }).answers).map((v) => String(v))
  }
  return null
}

/**
 * Reads `expectedCount` answers out of a pasted reply. Accepts
 * `{"answers": [...]}`, a bare `[...]` array, either wrapped in a code fence
 * or surrounded by chat prose — and, when a single answer is expected and
 * there's no JSON at all, the whole paste as that answer.
 */
export function parsePastedAnswers(text: string, expectedCount: number): string[] {
  const trimmed = text.trim()
  if (!trimmed) throw new PastedAnswersError('Nothing pasted.')

  const json = extractJson(trimmed)
  if (json) {
    let parsed: unknown
    try {
      parsed = JSON.parse(json)
    } catch {
      parsed = null
    }
    const answers = asStringArray(parsed)
    if (answers) {
      if (answers.length !== expectedCount) {
        throw new PastedAnswersError(`Pasted ${answers.length} answer(s), expected ${expectedCount}.`)
      }
      return answers
    }
  }

  // No usable JSON. One question means the paste can only be its answer.
  if (expectedCount === 1) return [trimmed]
  throw new PastedAnswersError(
    `Could not find ${expectedCount} answers in what was pasted — expected a JSON array, e.g. {"answers": [...]}.`,
  )
}
