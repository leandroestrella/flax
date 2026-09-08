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
import { getCv } from '@/api/client'
import {
  APPLICATION_STATUSES,
  CV_LANGUAGES,
  SALARY_PERIODS,
  type Application,
  type ApplicationPatch,
  type CvLanguage,
  type NewApplication,
} from '@/api/types'
import {
  EMPTY_FORM,
  toFormState,
  toManagedFields,
  toNewApplication,
  type FormState,
} from '@/lib/applicationForm'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Present when editing an existing application; absent when creating one. */
  application?: Application
  onCreate: (input: NewApplication) => Promise<unknown>
  onUpdate: (id: string, patch: ApplicationPatch) => Promise<unknown>
}

/** A Select can't hold an empty-string item value (Radix), so "no CV picked" needs its own sentinel. */
const NO_CV = '__none__'

export function ApplicationFormDialog({ open, onOpenChange, application, onCreate, onUpdate }: Props) {
  const { t } = useTranslation()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Only CV languages that actually have content are offered — a language
  // with nothing stored isn't a real choice, and letting cv_variant name one
  // would let the generator later quote a document that doesn't exist.
  const [availableCvLanguages, setAvailableCvLanguages] = useState<CvLanguage[]>([])
  // The LNDR-118 prompt: opens the moment status is set to Rejected, not on
  // every render where status happens to already be Rejected — reopening
  // edit on an already-rejected application shouldn't re-interrupt with a
  // prompt for a reason it may already have.
  const [rejectionPromptOpen, setRejectionPromptOpen] = useState(false)

  useEffect(() => {
    if (open) {
      setForm(application ? toFormState(application) : EMPTY_FORM)
      setError(null)
      setRejectionPromptOpen(false)
      void Promise.all(CV_LANGUAGES.map((lang) => getCv(lang).then((content) => (content.trim() ? lang : null)))).then(
        (langs) => setAvailableCvLanguages(langs.filter((l): l is CvLanguage => l !== null)),
      )
    }
  }, [open, application])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function setStatus(next: Application['status']) {
    const enteringRejected = next === 'Rejected' && form.status !== 'Rejected'
    set('status', next)
    if (enteringRejected) setRejectionPromptOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      // Editing sends only what the form asks about; the two fields the app
      // writes on its own (mdPath, pdfPaths) have no input here and must
      // survive the save untouched.
      if (application) await onUpdate(application.id, toManagedFields(form))
      else await onCreate(toNewApplication(form))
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
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="status" label={t('field.status')} help={<StatusHelp />} />
                {form.status === 'Rejected' && (
                  <button
                    type="button"
                    onClick={() => setRejectionPromptOpen(true)}
                    className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    {form.outcomeReason ? t('form.editReason') : t('form.addReason')}
                  </button>
                )}
              </div>
              <Select value={form.status} onValueChange={(v) => setStatus(v as Application['status'])}>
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
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="cvVariant" label={t('field.cvVariant')} help={t('help.cvVariant')} />
              <Select
                value={form.cvVariant || NO_CV}
                onValueChange={(v) => set('cvVariant', v === NO_CV ? '' : v)}
                disabled={availableCvLanguages.length === 0}
              >
                <SelectTrigger id="cvVariant" className="w-full">
                  <SelectValue placeholder={t('form.noCvStored')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CV}>{t('form.noCvVariant')}</SelectItem>
                  {availableCvLanguages.map((lang) => (
                    <SelectItem key={lang} value={lang}>
                      {lang}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="urlPrimary" label={t('field.url')} help={t('help.url')} />
              <Input id="urlPrimary" type="url" value={form.urlPrimary} onChange={(e) => set('urlPrimary', e.target.value)} />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <FieldLabel htmlFor="urlSecondary" label={t('field.urlSecondary')} help={t('help.urlSecondary')} />
              <Input id="urlSecondary" type="url" value={form.urlSecondary} onChange={(e) => set('urlSecondary', e.target.value)} />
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
              <FieldLabel htmlFor="contractType" label={t('field.contractType')} help={t('help.contractType')} />
              <Input id="contractType" value={form.contractType} onChange={(e) => set('contractType', e.target.value)} />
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

      {/* LNDR-118: opens the moment status turns Rejected, asking for an
          optional reason — reachable again afterwards via the "add/edit
          reason" link next to the status field, since the transition guard
          in setStatus only fires this automatically once. */}
      <Dialog open={rejectionPromptOpen} onOpenChange={setRejectionPromptOpen}>
        <DialogContent className="sm:max-w-sm" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{t('form.rejectionPromptTitle')}</DialogTitle>
            <DialogDescription>{t('form.rejectionPromptHint')}</DialogDescription>
          </DialogHeader>
          <Textarea
            value={form.outcomeReason}
            onChange={(e) => set('outcomeReason', e.target.value)}
            placeholder={t('form.rejectionPromptPlaceholder')}
            className="min-h-20"
            autoFocus
          />
          <DialogFooter>
            <Button type="button" onClick={() => setRejectionPromptOpen(false)}>
              {t('form.rejectionPromptDone')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
