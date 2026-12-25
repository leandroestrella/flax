/**
 * Generates a short, collision-free id: `<prefix>-<base36 timestamp>`, with a
 * numeric suffix appended if that's already taken. For
 * the sample data only: the backend gives real rows their ids.
 */
export function generateId(prefix: string, used: Set<string>): string {
  const base = `${prefix}-${Date.now().toString(36)}`
  let id = base
  let n = 2
  while (used.has(id)) {
    id = `${base}-${n}`
    n++
  }
  return id
}
