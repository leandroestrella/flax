/**
 * Editor for questions.json — every application-form question ever
 * answered, collapsed onto a canonical key so a re-phrasing ("What is your
 * notice period?", "Qual è il tuo preavviso?", "When can you start?") is
 * answered by lookup instead of a fresh model call. See
 * `lib/questionBank.ts` for the fuzzy match and docs/memory-stores.md.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon, TrashIcon } from 'lucide-react'
import { generateId } from '@/api/ids'
import type { QuestionBankEntry } from '@/api/types'
import { matchQuestion, slugifyKey, type QuestionMatch } from '@/lib/questionBank'
import { Button } from '@/components/ui/button'
import { CsvInput, LinesInput } from '@/components/ListInput'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { JsonPort } from '@/components/settings/JsonPort'
import { parseQuestionBank } from '@/lib/memoryImport'
import { cn } from 'cn'

interface Props {
  value: QuestionBankEntry[]
  onSave: (items: QuestionBankEntry[]) => Promise<void>
}

export function QuestionBankEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [items, setItems] = useState<QuestionBankEntry[]>(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Collapsed by default — this bank is headed for hundreds of entries once
  // the migrated Q&A pairs are imported; a hundred fully-open cards would be
  // unusable. Membership means expanded.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // The "try a question" panel: paste a new question, see whether the bank
  // already has it before touching the list of entries below.
  const [query, setQuery] = useState('')
  const [checked, setChecked] = useState(false)
  const [match, setMatch] = useState<QuestionMatch | null>(null)

  useEffect(() => setItems(value), [value])

  function checkMatch() {
    setMatch(matchQuestion(items, query))
    setChecked(true)
  }

  function resetQuery() {
    setQuery('')
    setChecked(false)
    setMatch(null)
  }

  /** The typed question was a re-phrasing of an existing entry — remember it as a variant. */
  function addVariantToMatch() {
    if (!match) return
    const trimmed = query.trim()
    setItems((prev) =>
      prev.map((item) =>
        item.id === match.entry.id
          ? {
              ...item,
              variants: item.variants.includes(trimmed) ? item.variants : [...item.variants, trimmed],
              updatedAt: new Date().toISOString(),
            }
          : item,
      ),
    )
    resetQuery()
  }

  /** No match (or the match was wrong) — start a brand new canonical entry from the typed text. */
  function addAsNewEntry() {
    const used = new Set(items.map((i) => i.id))
    const trimmed = query.trim()
    const id = generateId('QST', used)
    setItems((prev) => [
      ...prev,
      {
        id,
        key: slugifyKey(trimmed),
        question: trimmed,
        variants: trimmed ? [trimmed] : [],
        answer: '',
        tags: [],
        updatedAt: new Date().toISOString(),
      },
    ])
    // Nothing to hide yet on a freshly added entry — open it so the answer can be typed right away.
    setExpanded((prev) => new Set(prev).add(id))
    resetQuery()
  }

  function update(index: number, patch: Partial<QuestionBankEntry>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSave(items)
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <JsonPort
        value={items}
        parse={parseQuestionBank}
        onImport={setItems}
        hint={t('settings.json.hint.questionBank')}
      />

      <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
        <Label>{t('settings.questionBank.tryQuestion')}</Label>
        <p className="text-xs text-muted-foreground">{t('settings.questionBank.tryQuestionHint')}</p>
        <Textarea
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setChecked(false)
            setMatch(null)
          }}
          placeholder={t('settings.questionBank.placeholder.question')}
          className="min-h-16"
        />
        <Button type="button" variant="outline" size="sm" onClick={checkMatch} disabled={!query.trim()} className="self-start">
          {t('settings.questionBank.checkBank')}
        </Button>

        {checked && match && (
          <div className="flex flex-col gap-2 rounded-md bg-muted p-2.5 text-sm">
            <p className="text-muted-foreground">
              {t('settings.questionBank.matchFound', { key: match.entry.key })}
            </p>
            <p>{match.entry.answer || t('settings.questionBank.noAnswerYet')}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={addVariantToMatch}>
                {t('settings.questionBank.reuseThis')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={addAsNewEntry}>
                {t('settings.questionBank.saveAsNewInstead')}
              </Button>
            </div>
          </div>
        )}
        {checked && !match && (
          <div className="flex flex-col gap-2 rounded-md bg-muted p-2.5 text-sm">
            <p className="text-muted-foreground">{t('settings.questionBank.noMatch')}</p>
            <Button type="button" size="sm" onClick={addAsNewEntry} className="self-start">
              {t('settings.questionBank.addAsNew')}
            </Button>
          </div>
        )}
      </div>

      {items.map((item, i) => {
        const isExpanded = expanded.has(item.id)
        return (
          <div key={item.id} className="flex flex-col gap-3 rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleExpanded(item.id)}
                aria-label={isExpanded ? t('settings.questionBank.collapse') : t('settings.questionBank.expand')}
                className="shrink-0 rounded p-1 hover:bg-accent"
              >
                <ChevronDownIcon className={cn('size-4 transition-transform', !isExpanded && '-rotate-90')} />
              </button>
              <Input
                value={item.key}
                onChange={(e) => update(i, { key: e.target.value })}
                className="h-7 max-w-48 shrink-0 font-mono text-xs"
              />
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.question}</span>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeItem(i)}>
                <TrashIcon />
              </Button>
            </div>

            {isExpanded && (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label>{t('settings.questionBank.question')}</Label>
                  <Input value={item.question} onChange={(e) => update(i, { question: e.target.value })} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>{t('settings.questionBank.answer')}</Label>
                  <Textarea
                    value={item.answer}
                    onChange={(e) => update(i, { answer: e.target.value })}
                    placeholder={t('settings.questionBank.placeholder.answer')}
                    className="min-h-20"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>{t('settings.questionBank.variants')}</Label>
                  <p className="text-xs text-muted-foreground">{t('settings.questionBank.variantsHint')}</p>
                  <LinesInput
                    value={item.variants}
                    onChange={(next) => update(i, { variants: next })}
                    className="min-h-16"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label>{t('field.tags')}</Label>
                  <CsvInput value={item.tags} onChange={(next) => update(i, { tags: next })} />
                </div>
              </>
            )}
          </div>
        )
      })}

      {items.length === 0 && <p className="text-sm text-muted-foreground">{t('settings.questionBank.empty')}</p>}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const used = new Set(items.map((i) => i.id))
          const id = generateId('QST', used)
          setItems((prev) => [
            ...prev,
            { id, key: 'question', question: '', variants: [], answer: '', tags: [], updatedAt: new Date().toISOString() },
          ])
          setExpanded((prev) => new Set(prev).add(id))
        }}
        className="self-start"
      >
        <PlusIcon />
        {t('settings.questionBank.add')}
      </Button>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
