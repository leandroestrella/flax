# sheet setup

Three tabs, columns resolved by header name (never position) so reordering or
inserting columns can never corrupt the mapping — see
[apps-script/applications.js](../apps-script/applications.js).

Run `setupDataSheets` once from the Apps Script editor to create all three
tabs with their header row (safe to re-run; it never touches existing data).
See also [auth-setup.md](auth-setup.md) for `setupUsersTab` and the `Users`
allowlist tab these endpoints are gated behind.

## `Applications`

| column | notes |
| --- | --- |
| `id` | assigned by the backend (`APP-<base36 timestamp>`), immutable |
| `created_at` | ISO timestamp, set once on creation |
| `applied_at` | date string, set by the caller |
| `status` | the flow: `Draft` → `Applied` → `Screening` → `Interviewing` → `Final / Offer`, with `Rejected`, `Withdrawn` and `Ghosted` as terminal states |
| `company` | required on create |
| `role` | required on create |
| `url_primary` | job posting link |
| `url_secondary` | e.g. a company careers page, LinkedIn listing |
| `language` | the application's language, which is also the stored CV it used (`en` / `it` / `es`) — drives the cover-letter template and the CV the generator quotes |
| `location` | free text |
| `work_mode` | e.g. Remote / Hybrid / On-site |
| `contract_type` | e.g. Full-time / Contract |
| `salary_asked` | free text, exactly as asked — a figure or a range with its unit (`$75,000–85,000 USD gross annual`), or blank. Older rows hold a bare number. Non-numeric text is written with a leading apostrophe so Sheets keeps it as text |
| `salary_currency` | e.g. `EUR` — derived from `salary_asked` on save; on older rows, the currency of the bare number |
| `salary_period` | `Year` / `Month` / `Day` / `Hour` — derived from `salary_asked` on save; on older rows, the unit of the bare number |
| `next_action_date` | drives reminders/ghosting later |
| `outcome_reason` | free text, mainly for terminal states |
| `outcome_at` | date string; stamped with today's date the moment `status` moves to `Rejected`, `Withdrawn` or `Ghosted`, unless already set — overridable like any other field |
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
orphaned and gets swept — an integrity check lands with settings, later.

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

## `Activity`

An append-only changelog, written by `logActivity_` in Code.js alongside the
application/interview write paths — not a full field-level audit trail:
only creation, an application's status transitions, and either one's
deletion are logged. A logging failure never fails the write it's attached
to (see `logActivity_`'s own try/catch).

| column | notes |
| --- | --- |
| `id` | a UUID, assigned when the entry is logged |
| `timestamp` | ISO timestamp |
| `entity_type` | `application` or `interview` |
| `entity_id` | the application's or interview's id |
| `parent_id` | only set on an interview entry — its parent application's id, so the client can resolve company/role from its own already-loaded list rather than this sheet duplicating them |
| `action` | `created` / `status_changed` / `deleted` |
| `label` | a self-contained description (e.g. `Acme — Product Manager`), still meaningful after the entity itself is deleted |
| `detail` | extra context — for `status_changed`, the transition as `<old> → <new>` |

## adding a column to an existing tab

`setupDataSheets` only creates a tab that's missing entirely — for a tab that
already exists it does nothing, on purpose (never touches existing data). So
when a new field is added to the schema (e.g. `screening_qa` above), an
already-provisioned spreadsheet needs that header added by hand: open the
tab, add the new column name as a header cell anywhere in the row (order
doesn't matter — columns resolve by name). Until that cell exists, the field
reads back empty and writes to it are silently dropped, same as any other
unrecognized column.
