/**
 * Paste-in / copy-out for a whole memory store.
 *
 * The structured editors are field-by-field forms, which is right for editing
 * one item and unusable for loading many — the migrated question bank runs to
 * hundreds of entries. This is the bulk path: paste replaces the whole store
 * in the form (not on the server), so the normal save button still commits it
 * and a bad paste can be abandoned by navigating away.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { ImportError, toJson } from '@/lib/memoryImport'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface Props<T> {
  /** The store as it currently stands in the form, for the copy button. */
  value: T
  /** Throws `ImportError` with a readable message when the paste is wrong. */
  parse: (raw: string) => T
  /** Hands the parsed store back to the editor's own state. */
  onImport: (next: T) => void
  /** Describes what a valid paste looks like for this store. */
  hint: string
}

export function JsonPort<T>({ value, parse, onImport, hint }: Props<T>) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [raw, setRaw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  function handleImport() {
    setError(null)
    try {
      onImport(parse(raw))
      setRaw('')
      setOpen(false)
    } catch (err) {
      // An ImportError is written for the reader; anything else is a bug and
      // is shown as-is rather than dressed up as a validation message.
      setError(err instanceof ImportError ? err.message : String(err))
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(toJson(value))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard permission can be denied; the paste box below still shows
      // the JSON if the user opens it, so this is a soft failure.
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen((o) => !o)} className="-ml-2">
          {open ? <ChevronDownIcon /> : <ChevronRightIcon />}
          {t('settings.json.title')}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => void handleCopy()}>
          {copied ? t('settings.json.copied') : t('settings.json.copy')}
        </Button>
      </div>

      {open && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-muted-foreground">{hint}</p>
          <Textarea
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={t('settings.json.placeholder')}
            className="min-h-32 font-mono text-xs"
            spellCheck={false}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={handleImport} disabled={!raw.trim()}>
              {t('settings.json.import')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('settings.json.thenSave')}</span>
          </div>
        </div>
      )}
    </div>
  )
}
