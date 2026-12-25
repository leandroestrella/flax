/** Google's Sheets API as the scripts here use it, signed in as the service account the sync uses. */
import { readFileSync } from 'node:fs'
import { signAssertion, type Cell, type ServiceAccount } from '@lndrstrll/pomuku-server'

export type Tabs = Record<string, Cell[][]>
export interface TabProperties { title: string; sheetId: number; gridProperties: { rowCount: number; columnCount: number } }

export async function spreadsheet(id: string, keyFile: string) {
  const account = JSON.parse(readFileSync(keyFile, 'utf8')) as ServiceAccount
  const answer = await fetch(account.token_uri ?? 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signAssertion(account, Math.floor(Date.now() / 1000)) }),
  })
  if (!answer.ok) throw new Error(`google refused the service account: ${answer.status} ${await answer.text()}`)
  const { access_token: token } = (await answer.json()) as { access_token: string }

  /** One call on this spreadsheet; with a body, a write. */
  async function call<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error(`google answered ${response.status}: ${await response.text()}`)
    return (await response.json()) as T
  }

  /** Every tab's cells, dates as day counts, the way the sync reads them. */
  async function read(): Promise<{ tabs: Tabs; properties: Map<string, TabProperties> }> {
    const { sheets } = await call<{ sheets: { properties: TabProperties }[] }>('?fields=sheets.properties(title,sheetId,gridProperties(rowCount,columnCount))')
    const properties = new Map(sheets.map((sheet) => [sheet.properties.title, sheet.properties]))
    const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' })
    for (const title of properties.keys()) query.append('ranges', `'${title.replace(/'/g, "''")}'`)
    const found = await call<{ valueRanges: { values?: Cell[][] }[] }>(`/values:batchGet?${query}`)
    return { tabs: Object.fromEntries([...properties.keys()].map((title, index) => [title, found.valueRanges[index]?.values ?? []])), properties }
  }

  return { call, read }
}

export const text = (cell: Cell | undefined) => (cell === null || cell === undefined ? '' : String(cell).trim())
export const option = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined)
