/**
 * Editor for cv_en.md / cv_it.md / cv_es.md — text extractions of the three
 * CVs, so the generator reads the real thing rather than a summary. See
 * docs/memory-stores.md.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { CV_LANGUAGES, type CvLanguage } from '@/api/types'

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

  useEffect(() => setDrafts(value), [value])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await onSave(active, drafts[active])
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
          </Button>
        ))}
      </div>
      <Textarea
        value={drafts[active]}
        onChange={(e) => setDrafts((prev) => ({ ...prev, [active]: e.target.value }))}
        placeholder={t('settings.cv.placeholder')}
        className="min-h-64 font-mono text-sm"
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={saving} className="self-start">
        {saving ? t('form.saving') : t('form.save')}
      </Button>
    </form>
  )
}
