/**
 * The "what does this field hold?" affordance: a small info button beside a
 * label that opens a short explanation.
 *
 * A popover rather than a tooltip on purpose — a tooltip is hover-only, and
 * hover does not exist on a phone, which is where an unexplained field is
 * most likely to be met. Click and tap behave the same way everywhere.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { InfoIcon } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { APPLICATION_STATUSES } from '@/api/types'
import { cn } from 'cn'

export function FieldHelp({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('help.about', { field: label })}
          className="inline-flex shrink-0 items-center text-muted-foreground transition-colors hover:text-foreground"
        >
          <InfoIcon className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="text-xs leading-relaxed">{children}</PopoverContent>
    </Popover>
  )
}

/** A form label with its explanation attached. */
export function FieldLabel({
  htmlFor,
  label,
  help,
  className,
}: {
  htmlFor?: string
  label: string
  help: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      <FieldHelp label={label}>{help}</FieldHelp>
    </div>
  )
}

/**
 * What the eight statuses mean, and where the line falls between the three
 * that end an application — only one of which is somebody else's decision.
 * Shared by the form's status field and the list's status filter.
 */
export function StatusHelp() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <p>{t('help.statusIntro')}</p>
      <dl className="flex flex-col gap-1">
        {APPLICATION_STATUSES.map((status) => (
          <div key={status}>
            <dt className="inline font-medium">{t(`status.${status}`)} — </dt>
            <dd className="inline text-muted-foreground">{t(`help.status.${status}`)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
