/**
 * The changelog the app shows, read from the history log: an application or an
 * interview added or deleted, and an application's changes of status. The log
 * itself holds every change of every field; showing them all would bury the
 * few worth reading.
 */
import type { Database } from '@lndrstrll/pomuku-server'

/** A changelog is read as a recent feed, not paged through in full. */
const MAX_ENTRIES = 200

export interface ActivityEntry {
  id: string
  timestamp: string
  entityType: 'application' | 'interview'
  entityId: string
  /** An interview's application; empty for an application. */
  parentId: string
  action: 'created' | 'status_changed' | 'deleted'
  label: string
  /** For a change of status, `<old> → <new>`. */
  detail: string
}

const ACTIONS: Record<string, ActivityEntry['action']> = { create: 'created', update: 'status_changed', delete: 'deleted' }

// The log writes a row's fields in the schema's order, and status and
// applicationId come first in theirs: an entry that touches them opens with them.
const RECENT = `
  SELECT seq, at, action, entity, entity_id, label, changes FROM history
  WHERE (entity = 'applications' AND (action IN ('create', 'delete') OR (action = 'update' AND changes LIKE 'status: %')))
     OR (entity = 'interviews' AND action IN ('create', 'delete'))
  ORDER BY seq DESC LIMIT ${MAX_ENTRIES}`

type Logged = { seq: number; at: string; action: string; entity: string; entity_id: string; label: string; changes: string }

export async function recentActivity(db: Database): Promise<ActivityEntry[]> {
  const { rows } = await db.query<Logged>(RECENT)
  return rows.map(({ seq, at, action, entity, entity_id, label, changes }) => {
    const first = changes.split('; ', 1)[0]!
    return {
      id: String(seq),
      timestamp: at,
      entityType: entity === 'interviews' ? 'interview' : 'application',
      entityId: entity_id,
      parentId: entity === 'interviews' ? first.replace(/^applicationId: /, '') : '',
      action: ACTIONS[action]!,
      label,
      detail: action === 'update' ? first.replace(/^status: /, '') : '',
    }
  })
}
