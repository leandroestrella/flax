/**
 * Editor for evidence.json — proof points the generator picks two or three
 * of, by tag match, to keep numbers consistent across applications. English
 * is canonical; italian/spanish are optional frozen overrides (no override
 * means the model translates at generation time). See docs/memory-stores.md.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, PlusIcon, TrashIcon } from 'lucide-react'
import { generateId } from '@/api/ids'
import { emptyLocalizedText, type EvidenceItem } from '@/api/types'
import { Button } from '@/components/ui/button'
import { CsvInput, LinesInput } from '@/components/ListInput'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { JsonPort } from '@/components/settings/JsonPort'
import { parseEvidence } from '@/lib/memoryImport'
import { cn } from 'cn'

interface Props {
  value: EvidenceItem[]
  onSave: (items: EvidenceItem[]) => Promise<void>
}

export function EvidenceEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [items, setItems] = useState<EvidenceItem[]>(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Collapsed by default — 11 items at ~80 fields each is a wall of inputs
  // otherwise. Membership means expanded, so a freshly added item (below)
  // opens automatically without extra bookkeeping.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  useEffect(() => setItems(value), [value])

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function update(index: number, patch: Partial<EvidenceItem>) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  function updateLocalized(index: number, field: 'oneLine' | 'paragraph', lang: 'en' | 'it' | 'es', val: string) {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: { ...item[field], [lang]: val } } : item)),
    )
  }

  function addItem() {
    const used = new Set(items.map((i) => i.id))
    const id = generateId('EVI', used)
    setItems((prev) => [
      ...prev,
      { id, oneLine: emptyLocalizedText(), paragraph: emptyLocalizedText(), metrics: [], tags: [] },
    ])
    // A freshly added item has nothing to hide yet — open it so typing can start immediately.
    setExpanded((prev) => new Set(prev).add(id))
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
        parse={parseEvidence}
        onImport={setItems}
        hint={t('settings.json.hint.evidence')}
      />

      {items.map((item, i) => {
        const isExpanded = expanded.has(item.id)
        return (
          <div key={item.id} className="flex flex-col gap-3 rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleExpanded(item.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <ChevronDownIcon className={cn('size-4 shrink-0 transition-transform', !isExpanded && '-rotate-90')} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.oneLine.en || t('settings.evidence.untitled')}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{item.id}</span>
              </button>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeItem(i)}>
                <TrashIcon />
              </Button>
            </div>

            {isExpanded && (
              <>
                <div className="flex flex-col gap-1.5">
                  <Label>{t('settings.evidence.oneLine')}</Label>
                  <p className="text-xs text-muted-foreground">{t('settings.evidence.oneLineHint')}</p>
                  <Input
                    value={item.oneLine.en}
                    onChange={(e) => updateLocalized(i, 'oneLine', 'en', e.target.value)}
                    placeholder={t('settings.evidence.placeholder.oneLine')}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{t('settings.evidence.paragraph')}</Label>
                  <p className="text-xs text-muted-foreground">{t('settings.evidence.paragraphHint')}</p>
                  <Textarea
                    value={item.paragraph.en}
                    onChange={(e) => updateLocalized(i, 'paragraph', 'en', e.target.value)}
                    placeholder={t('settings.evidence.placeholder.paragraph')}
                    className="min-h-24"
                  />
                </div>

                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">{t('settings.evidence.overrides')}</summary>
                  <p className="mt-2 text-xs text-muted-foreground">{t('settings.evidence.overridesHint')}</p>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <Label>{t('settings.evidence.oneLineIt')}</Label>
                      <Input value={item.oneLine.it} onChange={(e) => updateLocalized(i, 'oneLine', 'it', e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>{t('settings.evidence.oneLineEs')}</Label>
                      <Input value={item.oneLine.es} onChange={(e) => updateLocalized(i, 'oneLine', 'es', e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>{t('settings.evidence.paragraphIt')}</Label>
                      <Textarea
                        value={item.paragraph.it}
                        onChange={(e) => updateLocalized(i, 'paragraph', 'it', e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>{t('settings.evidence.paragraphEs')}</Label>
                      <Textarea
                        value={item.paragraph.es}
                        onChange={(e) => updateLocalized(i, 'paragraph', 'es', e.target.value)}
                      />
                    </div>
                  </div>
                </details>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label>{t('settings.evidence.metrics')}</Label>
                    <p className="text-xs text-muted-foreground">{t('settings.evidence.metricsHint')}</p>
                    <LinesInput
                      value={item.metrics}
                      onChange={(next) => update(i, { metrics: next })}
                      placeholder={t('settings.evidence.placeholder.metrics')}
                      className="min-h-16"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label>{t('field.tags')}</Label>
                    <p className="text-xs text-muted-foreground">{t('settings.evidence.tagsHint')}</p>
                    <CsvInput
                      value={item.tags}
                      onChange={(next) => update(i, { tags: next })}
                      placeholder={t('settings.evidence.placeholder.tags')}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )
      })}

      {items.length === 0 && <p className="text-sm text-muted-foreground">{t('settings.evidence.empty')}</p>}

      <Button type="button" variant="outline" size="sm" onClick={addItem} className="self-start">
        <PlusIcon />
        {t('settings.evidence.add')}
      </Button>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
