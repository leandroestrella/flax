/**
 * Create/edit dialog for one application row. A single form handles both:
 * editing passes `application`, creating omits it.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FieldLabel, StatusHelp } from '@/components/FieldHelp'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { APPLICATION_STATUSES, SALARY_PERIODS, type Application, type ApplicationPatch, type NewApplication } from '@/api/types'

interface FormState {
  status: Application['status']
  company: string
  role: string
  urlPrimary: string
  location: string
  workMode: string
  contractType: string
  salaryAsked: string
  salaryCurrency: string
  salaryPeriod: string
  language: string
  appliedAt: string
  nextActionDate: string
  tags: string
}

const EMPTY: FormState = {
  status: 'Draft',
  company: '',
  role: '',
  urlPrimary: '',
  location: '',
  workMode: '',
  contractType: '',
  salaryAsked: '',
  salaryCurrency: '',
  salaryPeriod: '',
  language: '',
  appliedAt: '',
  nextActionDate: '',
  tags: '',
}

function toFormState(app: Application): FormState {
  return {
    status: app.status,
    company: app.company,
    role: app.role,
    urlPrimary: app.urlPrimary,
    location: app.location,
    workMode: app.workMode,
    contractType: app.contractType,
    salaryAsked: app.salaryAsked == null ? '' : String(app.salaryAsked),
    salaryCurrency: app.salaryCurrency,
    salaryPeriod: app.salaryPeriod,
    language: app.language,
    appliedAt: app.appliedAt,
    nextActionDate: app.nextActionDate,
    tags: app.tags.join(', '),
  }
}

function toPayload(form: FormState): NewApplication {
  return {
    status: form.status,
    company: form.company.trim(),
    role: form.role.trim(),
    urlPrimary: form.urlPrimary.trim(),
    urlSecondary: '',
    location: form.location.trim(),
    workMode: form.workMode.trim(),
    contractType: form.contractType.trim(),
    salaryAsked: form.salaryAsked === '' ? null : Number(form.salaryAsked),
    salaryCurrency: form.salaryCurrency.trim(),
    salaryPeriod: form.salaryPeriod,
    language: form.language.trim(),
    cvVariant: '',
    appliedAt: form.appliedAt,
    nextActionDate: form.nextActionDate,
    outcomeReason: '',
    mdPath: '',
    pdfPaths: [],
    tags: form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
  }
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Present when editing an existing application; absent when creating one. */
  application?: Application
  onCreate: (input: NewApplication) => Promise<unknown>
  onUpdate: (id: string, patch: ApplicationPatch) => Promise<unknown>
}

export function ApplicationFormDialog({ open, onOpenChange, application, onCreate, onUpdate }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<FormState>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setForm(application ? toFormState(application) : EMPTY)
      setError(null)
    }
  }, [open, application])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const payload = toPayload(form)
      if (application) await onUpdate(application.id, payload)
      else await onCreate(payload)
      onOpenChange(false)
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{application ? t('form.editTitle') : t('form.createTitle')}</DialogTitle>
            <DialogDescription>{t('form.description')}</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="company" label={t('field.company')} help={t('help.company')} />
              <Input id="company" required value={form.company} onChange={(e) => set('company', e.target.value)} />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="role" label={t('field.role')} help={t('help.role')} />
              <Input id="role" required value={form.role} onChange={(e) => set('role', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="status" label={t('field.status')} help={<StatusHelp />} />
              <Select value={form.status} onValueChange={(v) => set('status', v as Application['status'])}>
                <SelectTrigger id="status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APPLICATION_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`status.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="language" label={t('field.language')} help={t('help.language')} />
              <Input id="language" value={form.language} onChange={(e) => set('language', e.target.value)} placeholder="en" />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="urlPrimary" label={t('field.url')} help={t('help.url')} />
              <Input id="urlPrimary" type="url" value={form.urlPrimary} onChange={(e) => set('urlPrimary', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="location" label={t('field.location')} help={t('help.location')} />
              <Input id="location" value={form.location} onChange={(e) => set('location', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="workMode" label={t('field.workMode')} help={t('help.workMode')} />
              <Input id="workMode" value={form.workMode} onChange={(e) => set('workMode', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="salaryAsked" label={t('field.salary')} help={t('help.salary')} />
              <Input
                id="salaryAsked"
                type="number"
                value={form.salaryAsked}
                onChange={(e) => set('salaryAsked', e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="salaryCurrency" label={t('field.currency')} help={t('help.currency')} />
              <Input id="salaryCurrency" value={form.salaryCurrency} onChange={(e) => set('salaryCurrency', e.target.value)} placeholder="EUR" />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="salaryPeriod" label={t('field.salaryPeriod')} help={t('help.salaryPeriod')} />
              <Select value={form.salaryPeriod} onValueChange={(v) => set('salaryPeriod', v)}>
                <SelectTrigger id="salaryPeriod" className="w-full">
                  <SelectValue placeholder={t('field.salaryPeriod')} />
                </SelectTrigger>
                <SelectContent>
                  {SALARY_PERIODS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {t(`salaryPeriod.${p}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="appliedAt" label={t('field.appliedAt')} help={t('help.appliedAt')} />
              <Input id="appliedAt" type="date" value={form.appliedAt} onChange={(e) => set('appliedAt', e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="nextActionDate" label={t('field.nextActionDate')} help={t('help.nextActionDate')} />
              <Input
                id="nextActionDate"
                type="date"
                value={form.nextActionDate}
                onChange={(e) => set('nextActionDate', e.target.value)}
              />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="tags" label={t('field.tags')} help={t('help.tags')} />
              <Textarea id="tags" value={form.tags} onChange={(e) => set('tags', e.target.value)} placeholder="product, b2b" />
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? t('form.saving') : t('form.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
