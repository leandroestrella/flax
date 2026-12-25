import { expect, it } from 'vitest'
import { describePlan, planMove } from '../scripts/move-sheet.ts'
import { trackerSheet } from './testing.ts'

it('adds only the columns a tab lacks, and finds nothing odd in a sound sheet', () => {
  const tabs = trackerSheet()
  tabs.Users = [['Email', 'Owner'], ['owner@example.com', 'owner']]
  const plan = planMove(tabs)
  expect(plan).toEqual({ columns: [{ tab: 'Users', at: 2, headers: ['Language', 'Role'] }], rows: { Applications: 3, Interviews: 2, Users: 1 }, notes: [] })
  expect(describePlan(plan)).toContain('Users: add Language, Role')
  expect(planMove(trackerSheet()).columns).toEqual([])
})

it('lists every row the import would leave out or a person should see', () => {
  const tabs = trackerSheet()
  const [header, first] = tabs.Applications!
  const row = (cells: Record<string, string>) => header!.map((name) => cells[String(name)] ?? '')
  tabs.Applications!.push(row({}), [...first!], row({ company: 'No Id', role: 'PM' }), row({ id: 'APP-x', company: 'Bad', role: 'PM', status: 'Hired', applied_at: 'last week', screening_qa: '{' }))
  tabs.Interviews!.push(['INT-x', 'APP-gone'])
  delete tabs.Users
  expect(planMove(tabs).notes).toEqual([
    'Applications row 6: the id APP-aaa1 is there twice',
    'Applications row 7: no id; the import gives it one',
    'Applications row 8: status "Hired" is not one of: Draft, Applied, Screening, Interviewing, Final / Offer, Rejected, Withdrawn, Ghosted; applied_at must be a date written as YYYY-MM-DD; screening_qa must be a list of { question, answer }',
    'there is no Users tab',
    'Interviews row 4: there is no application APP-gone',
  ])
})
