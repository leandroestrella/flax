# sheet setup

Three tabs, columns resolved by header name (never position) so reordering or
inserting columns can never corrupt the mapping — see
[server/src/schema.ts](../server/src/schema.ts). The sheet is a full, editable
copy of the app's database, synced both ways: edit it freely, then **Sync →
Sync now**, or let the next visit to the app pick it up. How to connect it is
in the [backend's readme](../server/README.md#connecting-the-sheet).

Create each tab with its headers in the first row, spelled as below. A column
of your own, under any other header, is left alone.

## `Applications`

| column | notes |
| --- | --- |
| `id` | assigned by the backend (`APP-<base36 timestamp>`), immutable; leave it empty on a row added by hand |
| `created_at` | ISO timestamp, set once on creation |
| `applied_at` | a date |
| `status` | the flow: `Draft` → `Applied` → `Screening` → `Interviewing` → `Final / Offer`, with `Rejected`, `Withdrawn` and `Ghosted` as terminal states |
| `company` | required on create |
| `role` | required on create |
| `url_primary` | job posting link |
| `url_secondary` | e.g. a company careers page, LinkedIn listing |
| `language` | the application's language, which is also the stored CV it used (`en` / `it` / `es`) — drives the cover-letter template and the CV the generator quotes |
| `location` | free text |
| `work_mode` | e.g. Remote / Hybrid / On-site |
| `contract_type` | e.g. Full-time / Contract |
| `salary_asked` | free text, exactly as asked — a figure or a range with its unit (`$75,000–85,000 USD gross annual`), or blank. Older rows hold a bare number |
| `salary_currency` | e.g. `EUR` — derived from `salary_asked` on save; on older rows, the currency of the bare number |
| `salary_period` | `Year` / `Month` / `Day` / `Hour` — derived from `salary_asked` on save; on older rows, the unit of the bare number |
| `next_action_date` | drives reminders/ghosting later |
| `outcome_reason` | free text, mainly for terminal states |
| `outcome_at` | a date; stamped with today's date the moment `status` moves to `Rejected`, `Withdrawn` or `Ghosted`, unless already set — overridable like any other field |
| `md_path` | path to the generated markdown file on cPanel |
| `pdf_paths` | comma-separated list of generated cover-letter PDF paths |
| `tags` | comma-separated |
| `screening_qa` | JSON array of `{question, answer}` pairs — a plain comma-join doesn't work here since either field can itself contain a comma |

Dropped from an earlier draft of this schema: `role_category` (tags cover
it), `source` (readable from the URLs), `recruiter_name` / `recruiter_contact`
(moved to `Interviews` as `contact_name` / `contact_role` / `contact_email` /
`contact_phone`), and `cv_variant` (merged into `language`, since the two always
held the same value).

**The sheet row is the source of truth for existence.** A row with a dead
`md_path` is a repairable state the app should surface; a file with no row is
orphaned.

## `Interviews`

| column | notes |
| --- | --- |
| `id` | assigned by the backend (`INT-<base36 timestamp>`), immutable |
| `application_id` | foreign key into `Applications.id`, immutable after creation |
| `date` | |
| `round` | e.g. `1`, `2`, `final` |
| `format` | e.g. Video call / Phone / On-site |
| `contact_name` | |
| `contact_role` | e.g. `HR`, `Hiring Manager` |
| `contact_email` | |
| `contact_phone` | |
| `notes` | |
| `outcome` | free text |

## `Users`

Who may use the app: the whole of its access control.

| column | notes |
| --- | --- |
| `Email` | the Google account's address, matched whatever its case |
| `Owner` | the name the app shows |
| `Language` | `en`, `it` or `es` to open the app in it; empty to follow the browser |
| `Role` | `admin`, or empty for a member |

## the changelog

Every change, whether made in the app or in the sheet, is in the database's
history log, which the app's activity page reads. An `Activity` tab from
earlier versions is no longer written to; `server/scripts/move-history.ts`
carries it over.

## a new column

Add it to `server/src/schema.ts`, run `npm run migrations` there and apply the
result, then add its header to the tab, anywhere in the row. Until the header
exists the app keeps the field and the sheet just doesn't show it.
