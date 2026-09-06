/**
 * Text input over a `string[]`, stored and displayed comma-separated.
 *
 * The naive version — `value={list.join(', ')}` with `onChange={split}` — can't
 * be typed into: the moment you press `,` the parse drops the empty trailing
 * entry, the re-join erases the comma you just typed, and the same goes for the
 * space after it. So the raw text is held here and only *parsed* outwards; it
 * re-syncs from the prop when that arrives holding something the current text
 * doesn't already spell (a reload, a reset, an edit from elsewhere).
 */
import { useState } from 'react'
import { Input } from '@/components/ui/input'

/** Splits a comma-separated string into trimmed, non-empty entries. */
function splitCsv(value: string): string[] {
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
}

function sameEntries(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((entry, i) => entry === b[i])
}

interface Props extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange'> {
  value: string[]
  onChange: (next: string[]) => void
}

export function CsvInput({ value, onChange, ...props }: Props) {
  const [text, setText] = useState(() => value.join(', '))

  // Adjusting state on a changed prop, the render-phase way: only when `value`
  // is a different array *and* says something the current text doesn't already.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    if (!sameEntries(splitCsv(text), value)) setText(value.join(', '))
  }

  return (
    <Input
      {...props}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(splitCsv(e.target.value))
      }}
    />
  )
}
