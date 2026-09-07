/**
 * Editor for profile.json — static facts looked up directly at generation
 * time with no model call (visa, notice period, english level, ...). See
 * docs/memory-stores.md.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { CsvInput, LinesInput } from '@/components/ListInput'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Profile, ProfileLanguage, ProfileLink, SalaryRange } from '@/api/types'
import { JsonPort } from '@/components/settings/JsonPort'
import { parseProfile } from '@/lib/memoryImport'

interface Props {
  value: Profile
  onSave: (profile: Profile) => Promise<void>
}

export function ProfileEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<Profile>(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => setForm(value), [value])

  function set<K extends keyof Profile>(key: K, val: Profile[K]) {
    setForm((prev) => ({ ...prev, [key]: val }))
  }

  function updateRow<K extends 'languages' | 'salaryRanges' | 'links'>(
    key: K,
    index: number,
    patch: Partial<Profile[K][number]>,
  ) {
    setForm((prev) => {
      const rows = [...prev[key]] as Profile[K]
      rows[index] = { ...rows[index], ...patch } as Profile[K][number]
      return { ...prev, [key]: rows }
    })
  }

  function addRow<K extends 'languages' | 'salaryRanges' | 'links'>(key: K, row: Profile[K][number]) {
    setForm((prev) => ({ ...prev, [key]: [...prev[key], row] as Profile[K] }))
  }

  function removeRow<K extends 'languages' | 'salaryRanges' | 'links'>(key: K, index: number) {
    setForm((prev) => ({ ...prev, [key]: (prev[key] as unknown[]).filter((_, i) => i !== index) as Profile[K] }))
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
      <JsonPort value={form} parse={(raw) => parseProfile(raw, form)} onImport={setForm} hint={t('settings.json.hint.profile')} />

      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="fullName">{t('settings.profile.fullName')}</Label>
          <Input
            id="fullName"
            value={form.fullName}
            onChange={(e) => set('fullName', e.target.value)}
            placeholder={t('settings.profile.placeholder.fullName')}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">{t('settings.profile.email')}</Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            placeholder={t('settings.profile.placeholder.email')}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="phone">{t('settings.profile.phone')}</Label>
          <Input
            id="phone"
            value={form.phone}
            onChange={(e) => set('phone', e.target.value)}
            placeholder={t('settings.profile.placeholder.phone')}
          />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="location">{t('settings.profile.location')}</Label>
          <Input
            id="location"
            value={form.location}
            onChange={(e) => set('location', e.target.value)}
            placeholder={t('settings.profile.placeholder.location')}
          />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="citizenships">{t('settings.profile.citizenships')}</Label>
          <CsvInput
            id="citizenships"
            value={form.citizenships}
            onChange={(next) => set('citizenships', next)}
            placeholder={t('settings.profile.placeholder.citizenships')}
          />
        </div>
        <div className="col-span-2 flex items-center gap-2">
          <Checkbox
            id="euWorkRights"
            checked={form.euWorkRights}
            onCheckedChange={(checked) => set('euWorkRights', checked === true)}
          />
          <Label htmlFor="euWorkRights">{t('settings.profile.euWorkRights')}</Label>
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="noticePeriod">{t('settings.profile.noticePeriod')}</Label>
          <Input
            id="noticePeriod"
            value={form.noticePeriod}
            onChange={(e) => set('noticePeriod', e.target.value)}
            placeholder={t('settings.profile.placeholder.noticePeriod')}
          />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="education">{t('settings.profile.education')}</Label>
          <p className="text-xs text-muted-foreground">{t('settings.profile.educationHint')}</p>
          <LinesInput
            id="education"
            value={form.education}
            onChange={(next) => set('education', next)}
            placeholder={t('settings.profile.placeholder.education')}
            className="min-h-24"
          />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="certifications">{t('settings.profile.certifications')}</Label>
          <p className="text-xs text-muted-foreground">{t('settings.profile.certificationsHint')}</p>
          <LinesInput
            id="certifications"
            value={form.certifications}
            onChange={(next) => set('certifications', next)}
            placeholder={t('settings.profile.placeholder.certifications')}
            className="min-h-24"
          />
        </div>
      </div>

      <RowSection
        title={t('settings.profile.languages')}
        rows={form.languages}
        onAdd={() => addRow('languages', { code: '', level: '' })}
        onRemove={(i) => removeRow('languages', i)}
        renderRow={(row: ProfileLanguage, i) => (
          <>
            <Input
              placeholder={t('settings.profile.placeholder.languageCode')}
              aria-label={t('settings.profile.languageCode')}
              value={row.code}
              onChange={(e) => updateRow('languages', i, { code: e.target.value })}
              className="w-24"
            />
            <Input
              placeholder={t('settings.profile.placeholder.languageLevel')}
              aria-label={t('settings.profile.languageLevel')}
              value={row.level}
              onChange={(e) => updateRow('languages', i, { level: e.target.value })}
              className="flex-1"
            />
          </>
        )}
      />

      <RowSection
        title={t('settings.profile.salaryRanges')}
        hint={t('settings.profile.salaryRangesHint')}
        rows={form.salaryRanges}
        onAdd={() => addRow('salaryRanges', { currency: '', seniority: '', period: '', min: null, max: null })}
        onRemove={(i) => removeRow('salaryRanges', i)}
        renderRow={(row: SalaryRange, i) => (
          <>
            <Input
              placeholder={t('field.currency')}
              value={row.currency}
              onChange={(e) => updateRow('salaryRanges', i, { currency: e.target.value })}
              className="w-20"
            />
            <Input
              placeholder={t('settings.profile.seniority')}
              value={row.seniority}
              onChange={(e) => updateRow('salaryRanges', i, { seniority: e.target.value })}
              className="w-28"
            />
            <Input
              placeholder={t('field.salaryPeriod')}
              value={row.period}
              onChange={(e) => updateRow('salaryRanges', i, { period: e.target.value })}
              className="w-24"
            />
            <Input
              type="number"
              placeholder={t('settings.profile.min')}
              value={row.min ?? ''}
              onChange={(e) => updateRow('salaryRanges', i, { min: e.target.value === '' ? null : Number(e.target.value) })}
              className="w-24"
            />
            <Input
              type="number"
              placeholder={t('settings.profile.max')}
              value={row.max ?? ''}
              onChange={(e) => updateRow('salaryRanges', i, { max: e.target.value === '' ? null : Number(e.target.value) })}
              className="w-24"
            />
          </>
        )}
      />

      <RowSection
        title={t('settings.profile.links')}
        rows={form.links}
        onAdd={() => addRow('links', { label: '', url: '' })}
        onRemove={(i) => removeRow('links', i)}
        renderRow={(row: ProfileLink, i) => (
          <>
            <Input
              placeholder={t('settings.profile.placeholder.linkLabel')}
              aria-label={t('settings.profile.linkLabel')}
              value={row.label}
              onChange={(e) => updateRow('links', i, { label: e.target.value })}
              className="w-32"
            />
            <Input
              placeholder={t('settings.profile.placeholder.linkUrl')}
              aria-label={t('settings.profile.linkUrl')}
              value={row.url}
              onChange={(e) => updateRow('links', i, { url: e.target.value })}
              className="flex-1"
            />
          </>
        )}
      />

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}

function RowSection<T>({
  title,
  hint,
  rows,
  renderRow,
  onAdd,
  onRemove,
}: {
  title: string
  hint?: string
  rows: T[]
  renderRow: (row: T, index: number) => React.ReactNode
  onAdd: () => void
  onRemove: (index: number) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2">
      <Label>{title}</Label>
      {hint && <p className="-mt-1 text-xs text-muted-foreground">{hint}</p>}
      <div className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2">
            {renderRow(row, i)}
            <Button type="button" variant="ghost" size="icon-sm" onClick={() => onRemove(i)}>
              <XIcon />
            </Button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onAdd} className="self-start">
        <PlusIcon />
        {t('settings.addRow')}
      </Button>
    </div>
  )
}
