/**
 * The interview timeline for one application, as a collapsible section at the
 * bottom of its detail page. It used to be a side sheet behind a menu item —
 * one hop too many for something you want to see every time you open an
 * application that is actually in play.
 *
 * Contacts live on the interview rather than on the application row on
 * purpose: one application routinely involves several people across several
 * rounds, and flattening them onto the row loses which person belonged to
 * which conversation.
 */
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon, TrashIcon } from 'lucide-react'
import { addInterview, deleteInterview, getInterviews, OutdatedError, updateInterview } from '@/api/client'
import type { Application, ApplicationPatch, Interview, NewInterview } from '@/api/types'
import {
  Button,
  Checkbox,
  cn,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@lndrstrll/pomuku-ui'
import { keepEdits } from '@/lib/keepEdits'

/** Stored verbatim (they are product names), so they are not translated. */
const FORMATS = ['Phone', 'Google Meet', 'Teams', 'Webex', 'In person'] as const

/** Statuses an application can sit in and still be "moved forward" by logging an interview. */
const PROMOTABLE: Application['status'][] = ['Draft', 'Applied', 'Screening']

interface FormState {
  date: string
  round: string
  format: string
  contactName: string
  contactRole: string
  contactEmail: string
  contactPhone: string
  notes: string
  outcome: string
}

const EMPTY: FormState = {
  date: '',
  round: '',
  format: '',
  contactName: '',
  contactRole: '',
  contactEmail: '',
  contactPhone: '',
  notes: '',
  outcome: '',
}

function toFormState(i: Interview): FormState {
  return {
    date: i.date,
    round: i.round,
    format: i.format,
    contactName: i.contactName,
    contactRole: i.contactRole,
    contactEmail: i.contactEmail,
    contactPhone: i.contactPhone,
    notes: i.notes,
    outcome: i.outcome,
  }
}

/** Chronological, with undated entries last so a half-filled row never jumps to the top. */
function byDate(a: Interview, b: Interview): number {
  if (!a.date) return 1
  if (!b.date) return -1
  return a.date.localeCompare(b.date)
}

function isFuture(dateStr: string): boolean {
  if (!dateStr) return false
  return new Date(dateStr) >= new Date(new Date().toDateString())
}

interface Props {
  application: Application
  onPatchApplication: (id: string, patch: ApplicationPatch) => Promise<unknown>
}

export function InterviewSection({ application, onPatchApplication }: Props) {
  const { t } = useTranslation()
  const [interviews, setInterviews] = useState<Interview[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // null until the section is toggled by hand: an application with rounds
  // logged opens expanded, an empty one (a Draft, a fresh Applied) opens
  // collapsed rather than shouting about interviews it will never have.
  const [manualOpen, setManualOpen] = useState<boolean | null>(null)

  const [form, setForm] = useState<FormState>(EMPTY)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [promote, setPromote] = useState(true)

  const applicationId = application.id

  const load = useCallback(async () => {
    if (!applicationId) return
    setLoading(true)
    setError(null)
    try {
      setInterviews((await getInterviews(applicationId)).sort(byDate))
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [applicationId])

  useEffect(() => {
    if (!applicationId) return
    setFormOpen(false)
    setEditingId(null)
    void load()
  }, [applicationId, load])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function startAdd() {
    // Next round number, so logging round 3 after two rounds needs no typing.
    const highest = interviews.reduce((max, i) => Math.max(max, Number(i.round) || 0), 0)
    setForm({ ...EMPTY, round: String(highest + 1) })
    setEditingId(null)
    setPromote(true)
    setFormOpen(true)
  }

  function startEdit(interview: Interview) {
    setForm(toFormState(interview))
    setEditingId(interview.id)
    setFormOpen(true)
  }

  /**
   * Logging an interview moves the application forward — but as an offered
   * default, not a silent side effect, so the checkbox is visible and the
   * next action date only moves for an interview that hasn't happened yet.
   */
  async function applyPromotion() {
    if (editingId || !promote) return
    const patch: ApplicationPatch = {}
    if (PROMOTABLE.includes(application.status)) patch.status = 'Interviewing'
    if (isFuture(form.date)) patch.nextActionDate = form.date
    if (Object.keys(patch).length > 0) await onPatchApplication(application.id, patch)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!applicationId) return
    setSaving(true)
    setError(null)
    try {
      const payload: NewInterview = {
        applicationId,
        date: form.date,
        round: form.round.trim(),
        format: form.format,
        contactName: form.contactName.trim(),
        contactRole: form.contactRole.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        notes: form.notes.trim(),
        outcome: form.outcome.trim(),
      }
      if (editingId) {
        const { applicationId: _ignored, ...patch } = payload
        await updateInterview(editingId, patch)
      } else {
        await addInterview(payload)
        await applyPromotion()
      }
      setFormOpen(false)
      setEditingId(null)
      await load()
    } catch (err) {
      // It changed elsewhere: show it as it stands now, under what was typed.
      if (err instanceof OutdatedError && err.latest) {
        const latest = err.latest as Interview
        const opened = interviews.find((i) => i.id === latest.id)
        if (opened) setForm((typed) => keepEdits(typed, toFormState(opened), toFormState(latest)))
        setInterviews((prev) => prev.map((i) => (i.id === latest.id ? latest : i)).sort(byDate))
      }
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(interview: Interview) {
    if (!window.confirm(t('interview.confirmDelete', { round: interview.round || '?' }))) return
    setError(null)
    try {
      await deleteInterview(interview.id)
      await load()
    } catch (err) {
      setError(String(err))
    }
  }

  const promotionMatters = !editingId && (PROMOTABLE.includes(application.status) || isFuture(form.date))

  const open = manualOpen ?? (loading || interviews.length > 0)

  return (
    <section className="overflow-hidden rounded-lg border border-border/60">
      <button
        type="button"
        onClick={() => setManualOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-muted/40 px-3 py-2 text-left text-sm font-medium"
      >
        <ChevronDownIcon className={cn('size-4 transition-transform', !open && '-rotate-90')} />
        {t('interview.title')}
        <span className="text-muted-foreground">{interviews.length}</span>
      </button>

      {open && (
        <div className="flex flex-col gap-4 p-3">
          {loading && <p className="text-sm text-muted-foreground">{t('list.loading')}</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}

          {!loading && interviews.length === 0 && (
            <p className="text-sm text-muted-foreground">{t('interview.empty')}</p>
          )}

          {interviews.length > 0 && (
            <ol className="flex flex-col">
              {interviews.map((interview, index) => (
                <li key={interview.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {/* The rail: a dot per round, joined by a line except after the last. */}
                  <div className="flex flex-col items-center gap-1 pt-1.5">
                    <span className="size-2 shrink-0 rounded-full bg-muted-foreground/50" />
                    {index < interviews.length - 1 && <span className="w-px flex-1 bg-border" />}
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-lg border border-border/60 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-medium">
                          {interview.round ? t('interview.round', { n: interview.round }) : t('interview.unnumbered')}
                        </span>
                        {interview.date && (
                          <span className="text-xs text-muted-foreground tabular-nums">{interview.date}</span>
                        )}
                        {interview.format && (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] text-muted-foreground">
                            {interview.format}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={() => startEdit(interview)}>
                          {t('row.edit')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t('row.delete')}
                          onClick={() => void handleDelete(interview)}
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    </div>

                    {(interview.contactName || interview.contactRole) && (
                      <p className="text-sm">
                        {interview.contactName}
                        {interview.contactRole && (
                          <span className="text-muted-foreground"> · {interview.contactRole}</span>
                        )}
                      </p>
                    )}
                    {(interview.contactEmail || interview.contactPhone) && (
                      <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        {interview.contactEmail && <span className="truncate">{interview.contactEmail}</span>}
                        {interview.contactPhone && <span>{interview.contactPhone}</span>}
                      </p>
                    )}
                    {interview.notes && <p className="text-sm text-muted-foreground">{interview.notes}</p>}
                    {interview.outcome && (
                      <p className="text-xs">
                        <span className="text-muted-foreground">{t('interview.outcome')}: </span>
                        {interview.outcome}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {!formOpen && (
            <Button type="button" variant="outline" size="sm" onClick={startAdd} className="self-start">
              <PlusIcon />
              {t('interview.add')}
            </Button>
          )}

          {formOpen && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-lg border border-border/60 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-date">{t('interview.date')}</Label>
                  <Input id="i-date" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-round">{t('interview.roundNumber')}</Label>
                  <Input
                    id="i-round"
                    inputMode="numeric"
                    value={form.round}
                    onChange={(e) => set('round', e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-format">{t('interview.format')}</Label>
                <Select value={form.format} onValueChange={(v) => set('format', v)}>
                  <SelectTrigger id="i-format" className="w-full">
                    <SelectValue placeholder={t('interview.formatPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {FORMATS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-name">{t('interview.contactName')}</Label>
                  <Input id="i-name" value={form.contactName} onChange={(e) => set('contactName', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-role">{t('interview.contactRole')}</Label>
                  <Input id="i-role" value={form.contactRole} onChange={(e) => set('contactRole', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-email">{t('interview.contactEmail')}</Label>
                  <Input
                    id="i-email"
                    type="email"
                    value={form.contactEmail}
                    onChange={(e) => set('contactEmail', e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="i-phone">{t('interview.contactPhone')}</Label>
                  <Input id="i-phone" value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-notes">{t('interview.notes')}</Label>
                <Textarea
                  id="i-notes"
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  className="min-h-16"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="i-outcome">{t('interview.outcome')}</Label>
                <Input id="i-outcome" value={form.outcome} onChange={(e) => set('outcome', e.target.value)} />
              </div>

              {promotionMatters && (
                <label className="flex items-start gap-2 text-sm text-muted-foreground">
                  <Checkbox checked={promote} onCheckedChange={(v) => setPromote(v === true)} className="mt-0.5" />
                  <span>{t('interview.promote')}</span>
                </label>
              )}

              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? t('form.saving') : t('form.save')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setFormOpen(false)}>
                  {t('interview.cancel')}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
