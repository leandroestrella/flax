/**
 * Editor for the three cover-letter templates (cover_letter_template_en.md /
 * _it.md / _es.md) — the boilerplate around a cover letter's body (name/
 * contact header, dateline, salutation, sign-off, and — italian — a GDPR
 * consent line), as {{token}} text. See lib/coverLetter.ts for the token
 * list and the built-in defaults this falls back to when never customized.
 *
 * Same per-language-tabs-in-one-form shape as CvEditor, for the same reason:
 * three files on cPanel, one save button here.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CV_LANGUAGES, type CvLanguage } from '@/api/types'
import { defaultCoverLetterTemplate } from '@/lib/coverLetter'
import { cn } from 'cn'

interface Props {
  /** Raw stored content per language — '' means never customized (the default is shown instead, but nothing is written until saved). */
  value: Record<CvLanguage, string>
  onSave: (lang: CvLanguage, content: string) => Promise<void>
}

/** What the editor shows for a language that has no stored override yet. */
function effective(value: Record<CvLanguage, string>, lang: CvLanguage): string {
  return value[lang] || defaultCoverLetterTemplate(lang)
}

export function CoverLetterTemplateEditor({ value, onSave }: Props) {
  const { t } = useTranslation()
  const [drafts, setDrafts] = useState<Record<CvLanguage, string>>(
    Object.fromEntries(CV_LANGUAGES.map((lang) => [lang, effective(value, lang)])) as Record<CvLanguage, string>,
  )
  const [active, setActive] = useState<CvLanguage>('en')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Same pattern as CvEditor: adjust to a changed `value` without discarding
  // edits made since the last load.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setDrafts((prev) => {
      const next = Object.fromEntries(CV_LANGUAGES.map((lang) => [lang, effective(value, lang)])) as Record<CvLanguage, string>
      for (const lang of CV_LANGUAGES) if (prev[lang] !== effective(lastValue, lang)) next[lang] = prev[lang]
      return next
    })
    setLastValue(value)
  }

  const changed = CV_LANGUAGES.filter((lang) => drafts[lang] !== effective(value, lang))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      for (const lang of changed) await onSave(lang, drafts[lang])
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  function resetActive() {
    setDrafts((prev) => ({ ...prev, [active]: defaultCoverLetterTemplate(active) }))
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
      <p className="text-xs text-muted-foreground">{t('settings.coverLetterTemplate.tokensHint')}</p>
      <Textarea
        value={drafts[active]}
        onChange={(e) => setDrafts((prev) => ({ ...prev, [active]: e.target.value }))}
        className="min-h-64 font-mono text-sm"
      />
      <Button type="button" variant="ghost" size="sm" onClick={resetActive} className="self-start">
        <RotateCcwIcon />
        {t('settings.coverLetterTemplate.resetToDefault')}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving || changed.length === 0} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
