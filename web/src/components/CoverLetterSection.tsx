/**
 * The cover letter for one application — its own section on the detail
 * page, mirroring the markdown file's edit/save/copy/download pattern (see
 * `ApplicationDetailPage`). One editable body is stored per (application,
 * language): switching the language selector loads a separate draft rather
 * than overwriting the same one, so an earlier language's work is never
 * silently lost. See `lib/coverLetter.ts` for what differs between the
 * three languages and why, and its editable-template system (Settings →
 * cover letters).
 *
 * Copy-as-text is the primary action — pasting the assembled letter into an
 * application form's textarea is far more common than uploading a file.
 * "Generate PDF" is secondary: renders client-side (`lib/coverLetterPdf.tsx`),
 * uploads it to cPanel via the same file-storage endpoint as everything
 * else, records the path on the application's `pdfPaths`, and downloads a
 * local copy in the same click.
 *
 * "Generate with AI" drafts just the body (no salutation/sign-off/contact —
 * the template already supplies those) by reusing the exact same backend
 * action and manual/no-key fallback as the /generate page: one synthetic
 * "question" through `generateAnswers`/`buildPrompt`, so a paste-back reply
 * needs no JSON — `parsePastedAnswers` already treats a lone pasted answer
 * as the whole reply when only one question was asked.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckIcon,
  ClipboardPasteIcon,
  CopyIcon,
  DownloadIcon,
  FileTextIcon,
  PencilIcon,
  SparklesIcon,
  XIcon,
} from 'lucide-react'
import {
  buildPrompt,
  generateAnswers,
  getCoverLetterTemplate,
  getCv,
  getEvidence,
  getProfile,
  getVoice,
  readCoverLetterBody,
  writeCoverLetterBody,
  writeCoverLetterPdf,
} from '@/api/client'
import { EMPTY_PROFILE, type Application, type ApplicationPatch, type CvLanguage, type GenerateRequest } from '@/api/types'
import {
  COVER_LETTER_LANGUAGES,
  buildCoverLetter,
  coverLetterBodyPath,
  coverLetterPdfPath,
  defaultCoverLetterLanguage,
} from '@/lib/coverLetter'
import { pickEvidence } from '@/lib/evidenceMatch'
import { parsePastedAnswers, PastedAnswersError } from '@/lib/generateParse'
import { downloadBlob } from '@/lib/download'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from 'cn'

const LANGUAGE_NAME: Record<CvLanguage, string> = { en: 'English', it: 'Italian', es: 'Spanish' }

function coverLetterQuestion(lang: CvLanguage): string {
  return (
    `Write the body of a cover letter (2-4 short paragraphs) in ${LANGUAGE_NAME[lang]}, tailored to the job ` +
    'description and the candidate profile/evidence given above. Do not include a salutation, sign-off, date, ' +
    'or contact details — those are added separately. Just the body paragraphs.'
  )
}

export function CoverLetterSection({
  application,
  onPatchApplication,
}: {
  application: Application
  onPatchApplication: (id: string, patch: ApplicationPatch) => Promise<Application>
}) {
  const { t } = useTranslation()
  const [lang, setLang] = useState<CvLanguage>(defaultCoverLetterLanguage(application))
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [body, setBody] = useState<string>('')
  const [template, setTemplate] = useState<string>('')
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // AI drafting — job description is per-session only, not stored anywhere,
  // same as the /generate page's own JD field.
  const [showAi, setShowAi] = useState(false)
  const [jd, setJd] = useState('')
  const [aiBusy, setAiBusy] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [promptCopied, setPromptCopied] = useState(false)
  const [pasted, setPasted] = useState('')

  useEffect(() => {
    void getProfile().then(setProfile)
  }, [])

  useEffect(() => {
    setEditing(false)
    setError(null)
    setShowAi(false)
    setPrompt(null)
    setLoading(true)
    Promise.all([readCoverLetterBody(coverLetterBodyPath(application.id, lang)), getCoverLetterTemplate(lang)])
      .then(([b, tpl]) => {
        setBody(b)
        setTemplate(tpl)
      })
      .finally(() => setLoading(false))
  }, [application.id, lang])

  const hasBody = body.trim().length > 0
  const letter = hasBody ? buildCoverLetter(application, profile, body, lang, template) : null

  function startEdit() {
    setDraft(body)
    setEditing(true)
  }

  async function saveDraft() {
    setBusy(true)
    setError(null)
    try {
      await writeCoverLetterBody(coverLetterBodyPath(application.id, lang), draft)
      setBody(draft)
      setEditing(false)
    } catch (err) {
      setError(String(err))
    } finally {
      setBusy(false)
    }
  }

  async function copyText() {
    if (!letter) return
    try {
      await navigator.clipboard.writeText(letter)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard access can be denied; the letter is still visible to select by hand.
    }
  }

  async function generatePdf() {
    if (!letter) return
    setPdfBusy(true)
    setError(null)
    try {
      // @react-pdf/renderer is a large dependency (its own layout engine,
      // fontkit, etc.) — dynamically imported so it's only ever fetched by
      // someone who actually clicks this button, not bundled into the main
      // entry every visitor downloads (same reasoning as AboutPage's lazy
      // react-markdown/mermaid chunk in App.tsx).
      const { renderCoverLetterPdf } = await import('@/lib/coverLetterPdf')
      const blob = await renderCoverLetterPdf(letter)
      const path = coverLetterPdfPath(application.id, lang)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      await writeCoverLetterPdf(path, bytes)
      if (!application.pdfPaths.includes(path)) {
        await onPatchApplication(application.id, { pdfPaths: [...application.pdfPaths, path] })
      }
      downloadBlob(`${application.id}-${lang}.pdf`, blob)
    } catch (err) {
      setError(String(err))
    } finally {
      setPdfBusy(false)
    }
  }

  /** The context bundle both the automatic and manual AI paths send — identical shape to the /generate page's own request. */
  async function buildAiRequest(): Promise<GenerateRequest> {
    const [voice, cv, evidence] = await Promise.all([getVoice(), getCv(lang), getEvidence()])
    return {
      jd,
      voice,
      profile,
      cv,
      evidence: pickEvidence(evidence, jd, 3),
      questions: [{ text: coverLetterQuestion(lang), fewShot: [] }],
    }
  }

  async function handleGenerateAi() {
    setAiBusy(true)
    setAiError(null)
    try {
      const [answer] = await generateAnswers(await buildAiRequest())
      setDraft(answer ?? '')
      setEditing(true)
      setShowAi(false)
    } catch (err) {
      setAiError(String(err))
    } finally {
      setAiBusy(false)
    }
  }

  async function handleBuildPrompt() {
    setAiBusy(true)
    setAiError(null)
    try {
      const built = await buildPrompt(await buildAiRequest())
      setPrompt(`${built.system}\n\n---\n\n${built.user}`)
      setPromptCopied(false)
    } catch (err) {
      setAiError(String(err))
    } finally {
      setAiBusy(false)
    }
  }

  async function copyPrompt() {
    if (!prompt) return
    try {
      await navigator.clipboard.writeText(prompt)
      setPromptCopied(true)
    } catch {
      // Clipboard access can be denied; the prompt is still visible to select by hand.
    }
  }

  function applyPasted() {
    setAiError(null)
    try {
      const [answer] = parsePastedAnswers(pasted, 1)
      setDraft(answer)
      setEditing(true)
      setShowAi(false)
      setPrompt(null)
      setPasted('')
    } catch (err) {
      setAiError(err instanceof PastedAnswersError ? err.message : String(err))
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-medium">{t('detail.coverLetter.title')}</h2>
          <Select value={lang} onValueChange={(v) => setLang(v as CvLanguage)}>
            <SelectTrigger className="h-7 w-20 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COVER_LETTER_LANGUAGES.map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap gap-2">
          {editing ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAi((v) => !v)}
                className={cn(showAi && 'bg-muted text-foreground')}
              >
                <SparklesIcon />
                {t('detail.coverLetter.generateAi')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                <XIcon />
                {t('detail.coverLetter.cancel')}
              </Button>
              <Button type="button" size="sm" disabled={busy} onClick={() => void saveDraft()}>
                {busy ? t('detail.coverLetter.saving') : t('detail.coverLetter.save')}
              </Button>
            </>
          ) : (
            <>
              {letter && (
                <>
                  <Button type="button" variant="ghost" size="sm" onClick={() => void copyText()}>
                    {copied ? <CheckIcon /> : <CopyIcon />}
                    {copied ? t('detail.coverLetter.copied') : t('detail.coverLetter.copy')}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={pdfBusy} onClick={() => void generatePdf()}>
                    {pdfBusy ? <FileTextIcon className="animate-pulse" /> : <DownloadIcon />}
                    {pdfBusy ? t('detail.coverLetter.generatingPdf') : t('detail.coverLetter.generatePdf')}
                  </Button>
                </>
              )}
              <Button type="button" variant="outline" size="sm" disabled={loading} onClick={startEdit}>
                <PencilIcon />
                {hasBody ? t('detail.coverLetter.edit') : t('detail.coverLetter.write')}
              </Button>
            </>
          )}
        </div>
      </div>

      {editing && showAi && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-2.5">
          <p className="text-xs text-muted-foreground">{t('detail.coverLetter.aiHint')}</p>
          <Textarea
            value={jd}
            onChange={(e) => setJd(e.target.value)}
            placeholder={t('detail.coverLetter.aiJdPlaceholder')}
            className="min-h-20 text-sm"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={aiBusy} onClick={() => void handleGenerateAi()}>
              <SparklesIcon />
              {aiBusy ? t('generate.generating') : t('detail.coverLetter.generateAi')}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={aiBusy} onClick={() => void handleBuildPrompt()}>
              {t('generate.manual.buildPrompt')}
            </Button>
          </div>

          {prompt && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => void copyPrompt()}>
                  {promptCopied ? <CheckIcon /> : <CopyIcon />}
                  {promptCopied ? t('generate.manual.copied') : t('generate.manual.copyPrompt')}
                </Button>
              </div>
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
              <Button type="button" size="sm" onClick={applyPasted} disabled={!pasted.trim()} className="self-start">
                <ClipboardPasteIcon />
                {t('generate.manual.apply')}
              </Button>
            </>
          )}

          {aiError && <p className="text-sm text-destructive">{aiError}</p>}
        </div>
      )}

      {editing ? (
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('detail.coverLetter.placeholder')}
          className="min-h-48 text-sm"
        />
      ) : loading ? (
        <p className="text-sm text-muted-foreground">{t('detail.coverLetter.loading')}</p>
      ) : letter ? (
        <pre className={cn('font-sans text-sm whitespace-pre-wrap', 'text-foreground')}>{letter}</pre>
      ) : (
        <p className="text-sm text-muted-foreground">{t('detail.coverLetter.empty')}</p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
