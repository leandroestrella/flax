/**
 * Step 3 of the guided flow: the application's details, prefilled from the
 * fetched sources and (optionally) an AI pass over the job description, with
 * every field editable and source disagreements flagged next to the field.
 * Saving creates the application as a Draft — or updates it on a resumed one.
 */
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon } from 'lucide-react'
import { completePrompt } from '@/api/client'
import { CONTRACT_TYPES, CV_LANGUAGES, WORK_MODES, type JobPosting } from '@/api/types'
import type { FormState } from '@/lib/applicationForm'
import {
  buildJobFieldsPrompt,
  parseExtractedJobFields,
  promptToText,
  type ConflictField,
  type ExtractedJobFields,
  type FieldConflict,
} from '@/lib/guidedFlow'
import { AiRunner } from '@/components/guided/AiRunner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

interface Props {
  form: FormState
  onFormChange: (form: FormState) => void
  jd: string
  onJdChange: (jd: string) => void
  postings: JobPosting[]
  conflicts: FieldConflict[]
  /** The links look like two different jobs (see `looksLikeDifferentJobs`). */
  differentJobs: boolean
  notes: string[]
  onNotesChange: (notes: string[]) => void
  saving: boolean
  error: string | null
  onBack: () => void
  onSave: () => void
}

/** A select for a fixed set of values; "—" clears it (Radix can't hold an empty item value). */
function EnumSelect({ id, value, values, onChange, label }: { id: string; value: string; values: readonly string[]; onChange: (v: string) => void; label: (v: string) => string }) {
  return (
    <Select value={value || '__none__'} onValueChange={(v) => onChange(v === '__none__' ? '' : v)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__none__">—</SelectItem>
        {values.map((v) => (
          <SelectItem key={v} value={v}>
            {label(v)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ReviewStep({ form, onFormChange, jd, onJdChange, postings, conflicts, differentJobs, notes, onNotesChange, saving, error, onBack, onSave }: Props) {
  const { t } = useTranslation()
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => onFormChange({ ...form, [key]: value })
  const found = postings.some((p) => p.found)
  const canSave = form.company.trim().length > 0 && form.role.trim().length > 0

  function applyFields(fields: ExtractedJobFields) {
    onFormChange({
      ...form,
      company: fields.company || form.company,
      role: fields.role || form.role,
      location: fields.location || form.location,
      workMode: fields.workMode || form.workMode,
      contractType: fields.contractType || form.contractType,
      language: fields.language || form.language,
      salaryAsked: fields.salary || form.salaryAsked,
      tags: fields.tags.length ? fields.tags.join(', ') : form.tags,
    })
    onNotesChange(fields.notes)
  }

  function conflictFor(field: ConflictField) {
    const conflict = conflicts.find((c) => c.field === field)
    if (!conflict) return null
    return (
      <p className="flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
        <AlertTriangleIcon className="mt-0.5 size-3 shrink-0" />
        <span>
          {t('guided.review.conflict')}{' '}
          {conflict.values.map((v) => `${v.value} (${v.sources.join(', ')})`).join(' · ')}
        </span>
      </p>
    )
  }

  const prompt = () => buildJobFieldsPrompt(jd, postings)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t('guided.review.intro')}</p>
      {differentJobs && (
        <p className="flex items-start gap-1 rounded-md bg-amber-500/10 p-2.5 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
          {t('guided.review.differentJobs')}
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="g-jd">{t('guided.review.jd')}</Label>
        {found && jd ? (
          <details className="rounded-md border border-border/60 p-2 text-sm">
            <summary className="cursor-pointer text-muted-foreground">{t('guided.review.jdFound', { count: jd.length })}</summary>
            <Textarea id="g-jd" value={jd} onChange={(e) => onJdChange(e.target.value)} className="mt-2 min-h-48 text-sm" />
          </details>
        ) : (
          <Textarea id="g-jd" value={jd} onChange={(e) => onJdChange(e.target.value)} placeholder={t('guided.review.jdPlaceholder')} className="min-h-40 text-sm" />
        )}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
        <p className="text-xs text-muted-foreground">{t('guided.review.aiHint')}</p>
        <AiRunner
          runLabel={t('guided.review.fillWithAi')}
          disabled={!jd.trim()}
          onRun={async () => applyFields(parseExtractedJobFields(await completePrompt({ ...prompt(), json: true, purpose: 'jobFields' })))}
          buildPrompt={async () => promptToText(prompt())}
          onPaste={(reply) => applyFields(parseExtractedJobFields(reply))}
        />
      </div>

      {notes.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md bg-amber-500/10 p-2.5 text-sm text-amber-800 dark:text-amber-300">
          <p className="flex items-center gap-1 font-medium">
            <AlertTriangleIcon className="size-3.5" />
            {t('guided.review.notes')}
          </p>
          <ul className="list-disc pl-5">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-company">{t('field.company')}</Label>
          <Input id="g-company" value={form.company} onChange={(e) => set('company', e.target.value)} />
          {conflictFor('company')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-role">{t('field.role')}</Label>
          <Input id="g-role" value={form.role} onChange={(e) => set('role', e.target.value)} />
          {conflictFor('role')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-url">{t('field.url')}</Label>
          <Input id="g-url" value={form.urlPrimary} onChange={(e) => set('urlPrimary', e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-url2">{t('field.urlSecondary')}</Label>
          <Input id="g-url2" value={form.urlSecondary} onChange={(e) => set('urlSecondary', e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-location">{t('field.location')}</Label>
          <Input id="g-location" value={form.location} onChange={(e) => set('location', e.target.value)} />
          {conflictFor('location')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-workmode">{t('field.workMode')}</Label>
          <EnumSelect id="g-workmode" value={form.workMode} values={WORK_MODES} onChange={(v) => set('workMode', v)} label={(v) => t(`workMode.${v}`, { defaultValue: v })} />
          {conflictFor('workMode')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-contract">{t('field.contractType')}</Label>
          <EnumSelect id="g-contract" value={form.contractType} values={CONTRACT_TYPES} onChange={(v) => set('contractType', v)} label={(v) => t(`contractType.${v}`, { defaultValue: v })} />
          {conflictFor('contractType')}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-language">{t('field.language')}</Label>
          <EnumSelect id="g-language" value={form.language} values={CV_LANGUAGES} onChange={(v) => set('language', v)} label={(v) => t(`settings.cv.${v}`, { defaultValue: v })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-salary">{t('field.salary')}</Label>
          <Input id="g-salary" value={form.salaryAsked} onChange={(e) => set('salaryAsked', e.target.value)} placeholder={t('field.salaryPlaceholder')} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="g-next">{t('field.nextActionDate')}</Label>
          <Input id="g-next" type="date" value={form.nextActionDate} onChange={(e) => set('nextActionDate', e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="g-tags">{t('field.tags')}</Label>
          <Input id="g-tags" value={form.tags} onChange={(e) => set('tags', e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          {t('guided.back')}
        </Button>
        <Button type="button" disabled={!canSave || saving} onClick={onSave}>
          {saving ? t('form.saving') : t('guided.review.save')}
        </Button>
        {!canSave && <p className="text-xs text-muted-foreground">{t('guided.review.needsCompanyRole')}</p>}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
