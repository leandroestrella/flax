/**
 * Visual mapping for application status: an icon (so meaning survives without
 * colour) plus a colour class, per Linear/Jira/Monday/Trello's pattern of a
 * status pill carrying shape and colour together — see plan.md §5 and
 * LNDR-71.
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
