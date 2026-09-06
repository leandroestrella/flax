/**
 * Inputs over a `string[]`: `CsvInput` for short tokens on one line, and
 * `LinesInput` for entries that are prose and take one line each.
 *
 * Pick by whether an entry can contain a comma. Tags and citizenships can't,
 * so they read well comma-separated. A certification ("IFTS Tecnico della
 * Produzione Multimediale, Game e Gamification") or a metric ("0 → 1,000+
 * active connections") can, and comma-separating those silently splits one
 * entry into two — so they go one per line instead.
 *
 * Both hold the raw text rather than deriving it from the array on every
 * keystroke. The naive version — `value={list.join(sep)}` with a split on
 * change — can't be typed into: pressing the separator produces a parse that
 * drops the empty trailing entry and a re-join that erases the separator just
 * typed. The buffer re-syncs from the prop only when that arrives holding
 * something the current text doesn't already spell.
 */
import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

function split(text: string, separator: string): string[] {
  return text
    .split(separator)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function sameEntries(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((entry, i) => entry === b[i])
}

/** Raw editable text for `value`, kept in sync without clobbering what's being typed. */
function useBufferedText(value: string[], separator: string, join: string) {
  const [text, setText] = useState(() => value.join(join))

  // Adjusting state on a changed prop, the render-phase way.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (!sameEntries(split(text, separator), value)) setText(value.join(join))
  }

  return { text, setText }
}

interface CsvProps extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> {
  value: string[]
  onChange: (next: string[]) => void
}

/** One line of comma-separated tokens. */
export function CsvInput({ value, onChange, ...props }: CsvProps) {
  const { text, setText } = useBufferedText(value, ',', ', ')
  return (
    <Input
      {...props}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(split(e.target.value, ','))
      }}
    />
  )
}

interface LinesProps extends Omit<React.ComponentProps<'textarea'>, 'value' | 'onChange'> {
  value: string[]
  onChange: (next: string[]) => void
}

/** One entry per line — for values that can themselves contain a comma. */
export function LinesInput({ value, onChange, ...props }: LinesProps) {
  const { text, setText } = useBufferedText(value, '\n', '\n')
  return (
    <Textarea
      {...props}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(split(e.target.value, '\n'))
      }}
    />
  )
}
