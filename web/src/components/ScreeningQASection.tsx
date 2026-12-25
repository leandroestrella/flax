/**
 * The screening questions asked for one application, as a collapsible
 * section at the bottom of its detail page — same shape as `InterviewSection`,
 * but simpler: the list lives directly on the application record
 * (`screeningQA`, a JSON cell — see server/src/schema.ts) rather than
 * its own sheet, so every change is just a patch of the whole array through
 * `onPatchApplication`, no separate add/update/delete endpoints.
 *
 * Populating this list by hand is one path; a guided flow that extracts it
 * from pasted application-form text is the other.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon, TrashIcon } from 'lucide-react'
import { OutdatedError } from '@/api/client'
import type { Application, ApplicationPatch, ScreeningQuestion } from '@/api/types'
import { Button, cn, Input, Label, Textarea } from '@lndrstrll/pomuku-ui'

const EMPTY_ITEM: ScreeningQuestion = { question: '', answer: '' }

interface Props {
  application: Application
  onPatchApplication: (id: string, patch: ApplicationPatch) => Promise<unknown>
}

export function ScreeningQASection({ application, onPatchApplication }: Props) {
  const { t } = useTranslation()
  const items = application.screeningQA

  // null until toggled by hand: an application with questions logged opens
  // expanded, an empty one opens collapsed — same rule as InterviewSection.
  const [manualOpen, setManualOpen] = useState<boolean | null>(null)
  const [form, setForm] = useState<ScreeningQuestion>(EMPTY_ITEM)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setFormOpen(false)
    setEditingIndex(null)
  }, [application.id])

  function set<K extends keyof ScreeningQuestion>(key: K, value: ScreeningQuestion[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function startAdd() {
    setForm(EMPTY_ITEM)
    setEditingIndex(null)
    setFormOpen(true)
  }

  function startEdit(index: number) {
    setForm(items[index])
    setEditingIndex(index)
    setFormOpen(true)
  }

  async function save(next: ScreeningQuestion[]) {
    setSaving(true)
    setError(null)
    try {
      await onPatchApplication(application.id, { screeningQA: next })
      setFormOpen(false)
      setEditingIndex(null)
    } catch (err) {
      // The list changed elsewhere: follow the edited question to its new place, or add it if it's gone.
      if (err instanceof OutdatedError && err.latest && editingIndex !== null) {
        const now = (err.latest as Application).screeningQA.findIndex((item) => item.question === items[editingIndex]?.question)
        setEditingIndex(now === -1 ? null : now)
      }
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const entry: ScreeningQuestion = { question: form.question.trim(), answer: form.answer.trim() }
    const next =
      editingIndex === null ? [...items, entry] : items.map((item, i) => (i === editingIndex ? entry : item))
    await save(next)
  }

  async function handleDelete(index: number) {
    if (!window.confirm(t('screeningQA.confirmDelete'))) return
    await save(items.filter((_, i) => i !== index))
  }

  const open = manualOpen ?? items.length > 0

  return (
    <section className="overflow-hidden rounded-lg border border-border/60">
      <button
        type="button"
        onClick={() => setManualOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-muted/40 px-3 py-2 text-left text-sm font-medium"
      >
        <ChevronDownIcon className={cn('size-4 transition-transform', !open && '-rotate-90')} />
        {t('screeningQA.title')}
        <span className="text-muted-foreground">{items.length}</span>
      </button>

      {open && (
        <div className="flex flex-col gap-4 p-3">
          {error && <p className="text-sm text-destructive">{error}</p>}

          {items.length === 0 && <p className="text-sm text-muted-foreground">{t('screeningQA.empty')}</p>}

          {items.length > 0 && (
            <ul className="flex flex-col gap-2">
              {items.map((item, index) => (
                <li key={index} className="flex flex-col gap-1 rounded-lg border border-border/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">{item.question}</p>
                    <div className="flex shrink-0 gap-1">
                      <Button type="button" variant="ghost" size="sm" onClick={() => startEdit(index)}>
                        {t('row.edit')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('row.delete')}
                        onClick={() => void handleDelete(index)}
                      >
                        <TrashIcon />
                      </Button>
                    </div>
                  </div>
                  {item.answer ? (
                    <p className="text-sm text-muted-foreground">{item.answer}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground italic">{t('screeningQA.noAnswer')}</p>
                  )}
                </li>
              ))}
            </ul>
          )}

          {!formOpen && (
            <Button type="button" variant="outline" size="sm" onClick={startAdd} className="self-start">
              <PlusIcon />
              {t('screeningQA.add')}
            </Button>
          )}

          {formOpen && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-lg border border-border/60 p-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="qa-question">{t('screeningQA.question')}</Label>
                <Input id="qa-question" value={form.question} onChange={(e) => set('question', e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="qa-answer">{t('screeningQA.answer')}</Label>
                <Textarea
                  id="qa-answer"
                  value={form.answer}
                  onChange={(e) => set('answer', e.target.value)}
                  className="min-h-16"
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={saving || !form.question.trim()}>
                  {saving ? t('form.saving') : t('form.save')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setFormOpen(false)}>
                  {t('screeningQA.cancel')}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  )
}
