/**
 * Editor for settings.json — the ghosting-suggestion and follow-up-nudge
 * thresholds, per status. The one settings store that's app configuration
 * rather than content about you. See lib/activity.ts.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { GHOSTING_ELIGIBLE_STATUSES, FOLLOW_UP_ELIGIBLE_STATUSES } from '@/lib/activity'
import type { ApplicationStatus, AppSettings } from '@/api/types'

interface Props {
  value: AppSettings
  onSave: (settings: AppSettings) => Promise<void>
}

export function ReminderSettingsEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<AppSettings>(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => setForm(value), [value])

  function setGhosting(status: ApplicationStatus, days: number) {
    setForm((prev) => ({ ...prev, ghostingThresholdDays: { ...prev.ghostingThresholdDays, [status]: days } }))
  }

  function setFollowUp(status: ApplicationStatus, days: number) {
    setForm((prev) => ({ ...prev, followUpThresholdDays: { ...prev.followUpThresholdDays, [status]: days } }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSave(form)
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label>{t('settings.reminders.ghostingThreshold')}</Label>
        <p className="-mt-1 text-xs text-muted-foreground">{t('settings.reminders.ghostingThresholdHint')}</p>
        {GHOSTING_ELIGIBLE_STATUSES.map((status) => (
          <div key={status} className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm text-muted-foreground">{t(`status.${status}`)}</span>
            <Input
              type="number"
              min={1}
              aria-label={t(`status.${status}`)}
              value={form.ghostingThresholdDays[status] ?? ''}
              onChange={(e) => setGhosting(status, Number(e.target.value))}
              className="w-24"
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Label>{t('settings.reminders.followUpThreshold')}</Label>
        <p className="-mt-1 text-xs text-muted-foreground">{t('settings.reminders.followUpThresholdHint')}</p>
        {FOLLOW_UP_ELIGIBLE_STATUSES.map((status) => (
          <div key={status} className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm text-muted-foreground">{t(`status.${status}`)}</span>
            <Input
              type="number"
              min={1}
              aria-label={t(`status.${status}`)}
              value={form.followUpThresholdDays[status] ?? ''}
              onChange={(e) => setFollowUp(status, Number(e.target.value))}
              className="w-24"
            />
          </div>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
