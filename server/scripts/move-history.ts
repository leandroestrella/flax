/**
 * Carries the changelog of the backend before this one, the sheet's `Activity`
 * tab, into the database's history log, where the activity page now reads.
 *
 *   node scripts/move-history.ts --sheet <id> --key <service-account.json> --out <file.sql>
 *   node scripts/move-history.ts --from <Activity.json> --out <file.sql>       from a copy move-sheet.ts kept
 *   npx wrangler d1 execute DB --remote -c <settings file> --file <file.sql>
 *
 * Run it once the first import is done. That import logs every row of the
 * sheet as added on the day of the move, which would bury the real changelog,
 * so the first run also takes those entries out of the log.
 *
 * The old entries take the numbers below zero, before anything the database
 * logged itself. Running it again replaces what it brought, and nothing else.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { Cell } from '@lndrstrll/pomuku-server'
import { option, spreadsheet, text } from './google.ts'

const HEADERS = ['timestamp', 'entity_type', 'entity_id', 'parent_id', 'action', 'label', 'detail']
const TABLES: Record<string, string> = { application: 'applications', interview: 'interviews' }
const ACTIONS: Record<string, string> = { created: 'create', status_changed: 'update', deleted: 'delete' }

/** A text as SQL. A line break is written as its code, so that every entry stays on a line of its own. */
const quote = (value: string) => `'${value.replace(/'/g, "''").replaceAll('\0', '').replace(/\r\n?|\n/g, "'||char(10)||'")}'`

export function planHistory(tab: Cell[][], actor: string): { sql: string; entries: number; notes: string[] } {
  const [header = [], ...lines] = tab
  const at = HEADERS.map((name) => header.findIndex((cell) => text(cell) === name))
  if (at.includes(-1)) throw new Error(`the Activity tab has no ${HEADERS[at.indexOf(-1)]} column`)
  const notes: string[] = []
  const rows: string[][] = []
  for (const [index, line] of lines.entries()) {
    if (!line.some((cell) => text(cell))) continue
    const [when, entity, id, parent, action, label, detail] = at.map((column) => text(line[column])) as [string, string, string, string, string, string, string]
    if (!TABLES[entity] || !ACTIONS[action] || !id || Number.isNaN(Date.parse(when))) {
      notes.push(`Activity row ${index + 2} was left out: it isn't an entry this can read`)
      continue
    }
    // written as the log writes them, which is how activity.ts reads them back
    const changes = action === 'status_changed' ? `status: ${detail}` : entity === 'interview' ? `applicationId: ${parent}` : ''
    rows.push([new Date(when).toISOString(), actor, 'person', ACTIONS[action]!, TABLES[entity]!, id, label || id, changes])
  }
  rows.sort((a, b) => (a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0))
  return {
    sql: [
      "DELETE FROM history WHERE actor_kind = 'sheet' AND action = 'create' AND NOT EXISTS (SELECT 1 FROM history WHERE seq < 0);",
      'DELETE FROM history WHERE seq < 0;',
      ...rows.map((row, index) =>
        `INSERT INTO history (seq, at, actor, actor_kind, action, entity, entity_id, label, changes) VALUES (${index - rows.length}, ${row.map(quote).join(', ')});`),
      '',
    ].join('\n'),
    entries: rows.length,
    notes,
  }
}

async function main() {
  const [sheet, key, from, out] = [option('--sheet'), option('--key'), option('--from'), option('--out')]
  if (!out || !(from || (sheet && key))) {
    console.error('usage: node scripts/move-history.ts (--sheet <id> --key <service-account.json> | --from <Activity.json>) --out <file.sql>')
    process.exit(1)
  }
  const tab = from ? (JSON.parse(readFileSync(from, 'utf8')) as Cell[][]) : (await (await spreadsheet(sheet!, key!)).read()).tabs.Activity ?? []
  // the old log didn't say who; the app had one owner
  const plan = planHistory(tab, option('--actor') ?? 'owner')
  writeFileSync(out, plan.sql)
  console.log(`${plan.entries} entries written to ${out}`)
  for (const note of plan.notes) console.log(`  - ${note}`)
}

if (import.meta.main) await main()
