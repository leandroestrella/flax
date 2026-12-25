import { useTranslation } from 'react-i18next'
import { STATUS_META } from '@/lib/status'
import type { ApplicationStatus } from '@/api/types'
import { cn } from '@lndrstrll/pomuku-ui'

/** Status pill: icon + colour together, never colour alone — the icon is what carries the meaning. */
export function StatusBadge({ status, className }: { status: ApplicationStatus; className?: string }) {
  const { t } = useTranslation()
  const meta = STATUS_META[status]
  const Icon = meta.icon
  return (
    <span
      className={cn(
        'inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-4xl px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      <Icon className="size-3" />
      {t(`status.${status}`)}
    </span>
  )
}
