/**
 * Gets an applications spreadsheet from before this backend ready for its sync.
 * Little is needed: the columns the database has and a tab lacks (`Language`
 * and `Role` on Users) are added at its right, empty. It also reads every row
 * as the first import will, and lists what that import would leave out.
 *
 *   node scripts/move-sheet.ts --sheet <id> --key <service-account.json> --save <dir>           lists what it would do
 *   node scripts/move-sheet.ts --sheet <id> --key <service-account.json> --save <dir> --apply   does it
 *
 *   --save <dir>   keeps a copy of every tab as it was, one JSON file each; needed to apply
 *   --from <file>  reads the tabs from a JSON file ({ "<tab>": [[cells]] }) instead of Google; only for listing
 *
 * No cell with something in it is ever changed, and running it again adds nothing.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { columnLetter, readCell, type Table } from '@lndrstrll/pomuku-server'
import { schema } from '../src/schema.ts'
import { option, spreadsheet, text, type Tabs } from './google.ts'

export interface MovePlan {
  /** Headers to add at the right of a tab, the first at column `at`, counted from 0. */
  columns: { tab: string; at: number; headers: string[] }[]
  /** The rows the first import takes, per tab. */
  rows: Record<string, number>
  /** What a person should look at. */
  notes: string[]
}

export function planMove(tabs: Tabs): MovePlan {
  const plan: MovePlan = { columns: [], rows: {}, notes: [] }
  const ids: Record<string, Set<string>> = {}
  for (const table of [...Object.values(schema.tables), schema.users] as unknown as Table[]) {
    const values = tabs[table.tab]
    if (!values?.length) {
      plan.notes.push(`there is no ${table.tab} tab`)
      continue
    }
    const header = values[0]!.map(text)
    if (!header.includes(table.idHeader)) plan.notes.push(`${table.tab} has no ${table.idHeader} column: nothing of it would be read`)
    const missing = Object.values(table.columns).map((column) => column.header).filter((name) => !header.includes(name))
    if (missing.length) plan.columns.push({ tab: table.tab, at: header.length, headers: missing })

    const seen = (ids[table.name] = new Set<string>())
    plan.rows[table.tab] = 0
    for (const [index, line] of values.slice(1).entries()) {
      if (!line.some((cell) => text(cell))) continue
      const where = `${table.tab} row ${index + 2}`
      const id = text(line[header.indexOf(table.idHeader)])
      if (!id) plan.notes.push(table.idGiven ? `${where}: no ${table.idHeader}, so it is left out` : `${where}: no id; the import gives it one`)
      else if (seen.has(id)) plan.notes.push(`${where}: the id ${id} is there twice`)
      seen.add(id)
      const wrong = Object.values(table.columns).flatMap((column) => {
        const read = readCell(column, line[header.indexOf(column.header)] ?? null)
        return 'message' in read ? [`${column.header} ${read.message}`] : []
      })
      if (wrong.length) plan.notes.push(`${where}: ${wrong.join('; ')}`)
      else plan.rows[table.tab]!++
    }
  }
  const [header = [], ...lines] = tabs[schema.tables.interviews.tab] ?? []
  const parent = header.map(text).indexOf(schema.tables.interviews.columns.applicationId.header)
  for (const [index, line] of lines.entries()) {
    const id = text(line[parent])
    if (id && !ids.applications?.has(id)) plan.notes.push(`Interviews row ${index + 2}: there is no application ${id}`)
  }
  return plan
}

/** The plan as a person reads it. */
export function describePlan(plan: MovePlan): string {
  return [
    ...Object.entries(plan.rows).map(([tab, count]) => `${tab}: ${count} rows to import`),
    ...plan.columns.map(({ tab, headers }) => `${tab}: add ${headers.join(', ')}`),
    '',
    plan.notes.length ? `to look at (${plan.notes.length}):` : 'nothing odd found',
    ...plan.notes.map((note) => `  - ${note}`),
  ].join('\n')
}

async function main() {
  const [sheet, key, from, save] = [option('--sheet'), option('--key'), option('--from'), option('--save')]
  const apply = process.argv.includes('--apply')
  if (from) return console.log(describePlan(planMove(JSON.parse(readFileSync(from, 'utf8')))))
  if (!sheet || !key || (apply && !save)) {
    console.error('usage: node scripts/move-sheet.ts --sheet <id> --key <service-account.json> --save <dir> [--apply]')
    process.exit(1)
  }
  const { call, read } = await spreadsheet(sheet, key)
  const { tabs, properties } = await read()
  if (save) {
    mkdirSync(save, { recursive: true })
    for (const [title, values] of Object.entries(tabs)) {
      writeFileSync(join(save, `${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'tab'}.json`), JSON.stringify(values, null, 1))
    }
    console.log(`kept a copy of ${properties.size} tabs in ${save}\n`)
  }
  const plan = planMove(tabs)
  console.log(describePlan(plan))
  if (!plan.columns.length) return console.log('\nnothing to add: the sheet is ready')
  if (!apply) return console.log('\nnothing was written; run again with --apply to do it')

  const wider = plan.columns.flatMap(({ tab, at, headers }) => {
    const { sheetId, gridProperties } = properties.get(tab)!
    const short = at + headers.length - gridProperties.columnCount
    return short > 0 ? [{ appendDimension: { sheetId, dimension: 'COLUMNS', length: short } }] : []
  })
  if (wider.length) await call(':batchUpdate', { requests: wider })
  await call('/values:batchUpdate', {
    valueInputOption: 'RAW',
    data: plan.columns.map(({ tab, at, headers }) => ({ range: `${tab}!${columnLetter(at)}1`, values: [headers] })),
  })
  console.log('\ndone. now run the sync for the first import.')
}

if (import.meta.main) await main()
