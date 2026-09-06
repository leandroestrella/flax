/**
 * Editor for cv_en.md / cv_it.md / cv_es.md — text extractions of the three
 * CVs, so the generator reads the real thing rather than a summary. See
 * docs/memory-stores.md.
 *
 * The three languages are three files on cPanel but one form on screen, so
 * saving writes every language that changed, not just the tab in front of you.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CV_LANGUAGES, type CvLanguage } from '@/api/types'
import { cn } from 'cn'

interface Props {
  value: Record<CvLanguage, string>
  onSave: (lang: CvLanguage, content: string) => Promise<void>
}

export function CvEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState(value)
  const [active, setActive] = useState<CvLanguage>('en')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Adjust to a changed `value` without throwing away edits that haven't been
  // saved: take the incoming content per language, but keep any draft touched
  // since the last load. A blanket reset here used to wipe whichever two tabs
  // you weren't looking at, every time a save came back.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setDrafts((prev) => {
      const next = { ...value }
      for (const lang of CV_LANGUAGES) if (prev[lang] !== lastValue[lang]) next[lang] = prev[lang]
      return next
    })
    setLastValue(value)
  }

  const changed = CV_LANGUAGES.filter((lang) => drafts[lang] !== value[lang])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      // One file per language, so one write each — sequential, to stop after
      // the first failure rather than half-writing three files.
      for (const lang of changed) await onSave(lang, drafts[lang])
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex gap-1">
        {CV_LANGUAGES.map((lang) => (
          <Button
            key={lang}
            type="button"
            variant={active === lang ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setActive(lang)}
          >
            {t(`settings.cv.${lang}`)}
            <span
              aria-label={changed.includes(lang) ? t('settings.cv.unsaved') : undefined}
              className={cn('size-1.5 rounded-full bg-foreground/50', !changed.includes(lang) && 'invisible')}
            />
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t('settings.cv.savesAll')}</p>
      <Textarea
        value={drafts[active]}
        onChange={(e) => setDrafts((prev) => ({ ...prev, [active]: e.target.value }))}
        placeholder={t('settings.cv.placeholder')}
        className="min-h-64 font-mono text-sm"
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving || changed.length === 0} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
