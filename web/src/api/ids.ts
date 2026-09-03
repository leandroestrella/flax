/**
 * Generates a short, collision-free id: `<prefix>-<base36 timestamp>`, with a
 * numeric suffix appended if that's already taken. Mirrors
 * `apps-script/applications.js`'s `generateId` — mock mode needs its own
 * generator since it never reaches the backend.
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
