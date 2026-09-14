/**
 * The two ways every AI step in the guided flow can run, side by side: the
 * built-in provider (a key configured on the backend), or a prompt copied
 * into whichever assistant is already paid for, with its reply pasted back.
 * Both come from the same prompt, so they can't drift — the caller supplies
 * the built-in call, the prompt text, and what to do with a pasted reply.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon, ClipboardPasteIcon, CopyIcon, SparklesIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface Props {
  /** The built-in button's label, e.g. "fill in the fields with ai". */
  runLabel: string
  disabled?: boolean
  onRun: () => Promise<void>
  buildPrompt: () => Promise<string>
  /** Reads a pasted reply; throw to show the error. */
  onPaste: (reply: string) => void | Promise<void>
  /** Shown with the copied prompt, e.g. to attach screenshots in the external tool. */
  promptNote?: string
}

export function AiRunner({ runLabel, disabled, onRun, buildPrompt, onPaste, promptNote }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pasted, setPasted] = useState('')

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // Clipboard access can be denied; the prompt is still visible to select by hand.
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={disabled || busy} onClick={() => void run(onRun)}>
          <SparklesIcon />
          {busy ? t('guided.ai.working') : runLabel}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || busy}
          onClick={() =>
            void run(async () => {
              const text = await buildPrompt()
              setPrompt(text)
              setCopied(false)
              await copy(text)
            })
          }
        >
          <CopyIcon />
          {t('guided.ai.copyPrompt')}
        </Button>
      </div>

      {prompt && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => void copy(prompt)}>
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? t('generate.manual.copied') : t('generate.manual.copyPrompt')}
            </Button>
            {promptNote && <p className="text-xs text-amber-700 dark:text-amber-400">{promptNote}</p>}
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">{t('generate.manual.showPrompt')}</summary>
            <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{prompt}</pre>
          </details>
          <p className="text-xs text-muted-foreground">{t('generate.manual.pasteHint')}</p>
          <Textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={t('guided.ai.pastePlaceholder')} className="min-h-20 text-sm" />
          <Button
            type="button"
            size="sm"
            className="self-start"
            disabled={!pasted.trim() || busy}
            onClick={() =>
              void run(async () => {
                await onPaste(pasted)
                setPasted('')
                setPrompt(null)
              })
            }
          >
            <ClipboardPasteIcon />
            {t('guided.ai.apply')}
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
