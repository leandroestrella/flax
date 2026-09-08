/**
 * The guided application flow: paste a job posting, then (optionally) an
 * application form's screening questions, and land on a fresh application
 * with both already filled in — the whole point being that logging an
 * application should take less typing, not more forms to fill by hand.
 *
 * Two independent steps, not one combined paste, per the reference
 * discussion: a job posting and a screening-question form are different
 * pieces of text that don't always arrive together. Each step reuses the
 * exact `generateAnswers`/`buildPrompt` plumbing `/generate` and the
 * cover-letter AI draft already use — one synthetic extraction "question,"
 * the same no-API-key manual paste-back fallback, no new backend action.
 * See `lib/guidedFlow.ts` for the question text and the JSON parsing.
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CheckIcon, ClipboardPasteIcon, CopyIcon, SparklesIcon, TrashIcon } from 'lucide-react'
import { buildPrompt, generateAnswers } from '@/api/client'
import { useApplications } from '@/api/ApplicationsProvider'
import { CONTRACT_TYPES, EMPTY_PROFILE, WORK_MODES, type GenerateRequest, type ScreeningQuestion } from '@/api/types'
import { EMPTY_FORM, toNewApplication, type FormState } from '@/lib/applicationForm'
import { parsePastedAnswers } from '@/lib/generateParse'
import {
  GuidedExtractionError,
  buildJobPostingExtractionQuestion,
  buildScreeningExtractionQuestion,
  parseExtractedJobFields,
  parseExtractedScreeningQA,
  type ExtractedJobFields,
} from '@/lib/guidedFlow'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/**
 * The paste box plus its automatic/manual extraction controls — identical
 * shape for both steps, only the question/parser/placeholder differ.
 */
function ExtractionPanel<T>({
  label,
  placeholder,
  buildQuestion,
  parse,
  onExtracted,
}: {
  label: string
  placeholder: string
  buildQuestion: () => string
  parse: (raw: string) => T
  onExtracted: (result: T) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [promptCopied, setPromptCopied] = useState(false)
  const [pasted, setPasted] = useState('')

  function buildRequest(): GenerateRequest {
    return { jd: text, voice: '', profile: EMPTY_PROFILE, cv: '', evidence: [], questions: [{ text: buildQuestion(), fewShot: [] }] }
  }

  function applyExtracted(raw: string) {
    try {
      onExtracted(parse(raw))
      setError(null)
      return true
    } catch (err) {
      setError(err instanceof GuidedExtractionError ? err.message : String(err))
      return false
    }
  }

  async function handleExtract() {
    setBusy(true)
    setError(null)
    try {
      const [answer] = await generateAnswers(buildRequest())
      applyExtracted(answer ?? '')
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }

  async function handleBuildPrompt() {
    setBusy(true)
    setError(null)
    try {
      const built = await buildPrompt(buildRequest())
      setPrompt(`${built.system}\n\n---\n\n${built.user}`)
      setPromptCopied(false)
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }

  function handleApplyPasted() {
    setError(null)
    try {
      const [answer] = parsePastedAnswers(pasted, 1)
      if (applyExtracted(answer)) {
        setPrompt(null)
        setPasted('')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      // Clipboard access can be denied; the prompt is still visible to select by hand.
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
      <Label>{label}</Label>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className="min-h-32 text-sm" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={busy || !text.trim()} onClick={() => void handleExtract()}>
          <SparklesIcon />
          {busy ? t('generate.generating') : t('guided.extract')}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={busy || !text.trim()} onClick={() => void handleBuildPrompt()}>
          {t('generate.manual.buildPrompt')}
        </Button>
      </div>

      {prompt && (
        <>
          <Button
            type="button"
            size="sm"
            className="self-start"
            onClick={() => {
              void copy(prompt)
              setPromptCopied(true)
            }}
          >
            {promptCopied ? <CheckIcon /> : <CopyIcon />}
            {promptCopied ? t('generate.manual.copied') : t('generate.manual.copyPrompt')}
          </Button>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">{t('generate.manual.showPrompt')}</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{prompt}</pre>
          </details>
          <p className="text-xs text-muted-foreground">{t('generate.manual.pasteHint')}</p>
          <Textarea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={t('generate.manual.placeholder.paste')}
            className="min-h-16 text-sm"
          />
          <Button type="button" size="sm" className="self-start" disabled={!pasted.trim()} onClick={handleApplyPasted}>
            <ClipboardPasteIcon />
            {t('generate.manual.apply')}
          </Button>
        </>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

export function GuidedApplicationPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { create } = useApplications()

  const [step, setStep] = useState<1 | 2>(1)
  const [extracted, setExtracted] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [qa, setQa] = useState<ScreeningQuestion[]>([])
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function applyJobFields(fields: ExtractedJobFields) {
    setExtracted(true)
    setForm((prev) => ({
      ...prev,
      company: fields.company || prev.company,
      role: fields.role || prev.role,
      urlPrimary: fields.urlPrimary || prev.urlPrimary,
      urlSecondary: fields.urlSecondary || prev.urlSecondary,
      location: fields.location || prev.location,
      workMode: fields.workMode || prev.workMode,
      contractType: fields.contractType || prev.contractType,
    }))
  }

  function updateQa(index: number, patch: Partial<ScreeningQuestion>) {
    setQa((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const canCreate = form.company.trim().length > 0 && form.role.trim().length > 0

  async function handleCreate() {
    if (!canCreate) return
    setCreating(true)
    setCreateError(null)
    try {
      const app = await create({ ...toNewApplication(form), screeningQA: qa })
      void navigate(`/applications/${app.id}`)
    } catch (err) {
      setCreateError(String(err))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h2 className="text-base font-semibold">{t('guided.title')}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{t('guided.intro')}</p>
      <p className="text-xs text-muted-foreground">{t('guided.step', { step, total: 2 })}</p>

      {step === 1 && (
        <>
          <ExtractionPanel
            label={t('guided.jobPosting')}
            placeholder={t('generate.placeholder.jd')}
            buildQuestion={buildJobPostingExtractionQuestion}
            parse={parseExtractedJobFields}
            onExtracted={applyJobFields}
          />

          {extracted && (
            <div className="flex flex-col gap-3 rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">{t('guided.reviewFields')}</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-company">{t('field.company')}</Label>
                  <Input id="g-company" value={form.company} onChange={(e) => set('company', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-role">{t('field.role')}</Label>
                  <Input id="g-role" value={form.role} onChange={(e) => set('role', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-url">{t('field.url')}</Label>
                  <Input id="g-url" value={form.urlPrimary} onChange={(e) => set('urlPrimary', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-url2">{t('field.urlSecondary')}</Label>
                  <Input id="g-url2" value={form.urlSecondary} onChange={(e) => set('urlSecondary', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-location">{t('field.location')}</Label>
                  <Input id="g-location" value={form.location} onChange={(e) => set('location', e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-workmode">{t('field.workMode')}</Label>
                  <Select value={form.workMode} onValueChange={(v) => set('workMode', v)}>
                    <SelectTrigger id="g-workmode" className="w-full">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {WORK_MODES.map((m) => (
                        <SelectItem key={m} value={m}>
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="g-contract">{t('field.contractType')}</Label>
                  <Select value={form.contractType} onValueChange={(v) => set('contractType', v)}>
                    <SelectTrigger id="g-contract" className="w-full">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTRACT_TYPES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          <Button type="button" onClick={() => setStep(2)} className="self-start">
            {t('guided.next')}
          </Button>
        </>
      )}

      {step === 2 && (
        <>
          <ExtractionPanel
            label={t('guided.applicationForm')}
            placeholder={t('guided.placeholder.applicationForm')}
            buildQuestion={buildScreeningExtractionQuestion}
            parse={parseExtractedScreeningQA}
            onExtracted={setQa}
          />

          {qa.length > 0 && (
            <ul className="flex flex-col gap-2">
              {qa.map((item, index) => (
                <li key={index} className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
                  <Input value={item.question} onChange={(e) => updateQa(index, { question: e.target.value })} />
                  <Textarea
                    value={item.answer}
                    onChange={(e) => updateQa(index, { answer: e.target.value })}
                    className="min-h-14 text-sm"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="self-start text-destructive hover:text-destructive"
                    onClick={() => setQa((prev) => prev.filter((_, i) => i !== index))}
                  >
                    <TrashIcon />
                    {t('row.delete')}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              {t('guided.back')}
            </Button>
            <Button type="button" disabled={!canCreate || creating} onClick={() => void handleCreate()}>
              {creating ? t('form.saving') : t('guided.createApplication')}
            </Button>
            {!canCreate && <p className="text-xs text-muted-foreground">{t('guided.needsCompanyRole')}</p>}
          </div>
          {createError && <p className="text-sm text-destructive">{createError}</p>}
        </>
      )}
    </div>
  )
}
