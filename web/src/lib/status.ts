/**
 * Visual mapping for application status: an icon (so meaning survives without
 * colour) plus a colour class, per Linear/Jira/Monday/Trello's pattern of a
 * status pill carrying shape and colour together — see plan.md §5.
 */
import {
  CircleDashedIcon,
  SendIcon,
  SearchIcon,
  UsersIcon,
  TrophyIcon,
  XCircleIcon,
  MinusCircleIcon,
  GhostIcon,
  type LucideIcon,
} from 'lucide-react'
import type { ApplicationStatus } from '@/api/types'

interface StatusMeta {
  icon: LucideIcon
  /** Tailwind text/bg color tokens applied to the icon and pill background. */
  className: string
}

/** The live pipeline, most advanced first — closest to an offer sits at the top. */
const ACTIVE_ORDER: ApplicationStatus[] = ['Final / Offer', 'Interviewing', 'Screening', 'Applied', 'Draft']

/** Terminal states (see TERMINAL_STATUSES): nothing leaves them, so they sink to the bottom. */
const TERMINAL_ORDER: ApplicationStatus[] = ['Ghosted', 'Withdrawn', 'Rejected']

/**
 * The order statuses are shown in, in the list groups and the status filter.
 *
 * Deliberately not `APPLICATION_STATUSES`' order: that one mirrors the sheet's
 * own flow order and the backend's "fall back to the first status" behaviour
 * (see apps-script/applications.js), so it stays the data model and this stays
 * presentation.
 */
export const STATUS_DISPLAY_ORDER: ApplicationStatus[] = [...ACTIVE_ORDER, ...TERMINAL_ORDER]

export const STATUS_META: Record<ApplicationStatus, StatusMeta> = {
  Draft: { icon: CircleDashedIcon, className: 'text-muted-foreground bg-muted' },
  Applied: { icon: SendIcon, className: 'text-blue-600 bg-blue-500/10 dark:text-blue-400' },
  Screening: { icon: SearchIcon, className: 'text-amber-600 bg-amber-500/10 dark:text-amber-400' },
  Interviewing: { icon: UsersIcon, className: 'text-violet-600 bg-violet-500/10 dark:text-violet-400' },
  'Final / Offer': { icon: TrophyIcon, className: 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-400' },
  Rejected: { icon: XCircleIcon, className: 'text-red-600 bg-red-500/10 dark:text-red-400' },
  Withdrawn: { icon: MinusCircleIcon, className: 'text-muted-foreground bg-muted' },
  Ghosted: { icon: GhostIcon, className: 'text-muted-foreground bg-muted' },
}
