/**
 * A form that is open while its record changes elsewhere: what was typed stays,
 * and the fields nobody touched take the record's newer values. `opened` is the
 * form as the record filled it, `latest` as it would fill it now.
 */
export function keepEdits<T extends object>(typed: T, opened: T, latest: T): T {
  const next = { ...latest }
  for (const key of Object.keys(typed) as (keyof T)[]) if (typed[key] !== opened[key]) next[key] = typed[key]
  return next
}
