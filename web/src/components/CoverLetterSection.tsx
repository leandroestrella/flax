/**
 * The cover letter for one application — its own section on the detail
 * page, mirroring the markdown file's edit/save/copy/download pattern (see
 * `ApplicationDetailPage`), and step 5 of the guided flow. One editable body
 * is stored per (application, language): switching the language selector
 * loads a separate draft rather than overwriting the same one, so an earlier
 * language's work is never silently lost. See `lib/coverLetter.ts` for what
 * differs between the three languages and why, and its editable-template
 * system (Settings → cover letters).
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
 * as the whole reply when only one question was asked. Around that:
 *  - the proof points the draft draws on are shown and can be swapped first
 *    (tag matching is a starting point, not a verdict);
 *  - a note ("shorter, mention contractor availability") regenerates from
 *    the current draft;
 *  - the draft is checked against the voice rules as it's edited
 *    (`lib/voiceCheck.ts`, no model call).
 */
import { useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon, CopyIcon, DownloadIcon, FileTextIcon, PencilIcon, PlusIcon, SparklesIcon, TrashIcon, XIcon } from 'lucide-react'
import {
  buildPrompt,
  deleteCoverLetterFiles,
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
import { EMPTY_PROFILE, type Application, type ApplicationPatch, type CvLanguage, type EvidenceItem, type GenerateRequest } from '@/api/types'
import {
  COVER_LETTER_LANGUAGES,
  buildCoverLetter,
  coverLetterBodyPath,
  coverLetterPdfFileName,
  coverLetterPdfPath,
  defaultCoverLetterLanguage,
} from '@/lib/coverLetter'
import { pickEvidence } from '@/lib/evidenceMatch'
import { parsePastedAnswers } from '@/lib/generateParse'
import { promptToText } from '@/lib/guidedFlow'
import { checkVoice } from '@/lib/voiceCheck'
import { downloadBlob } from '@/lib/download'
import { AiRunner } from '@/components/guided/AiRunner'
import {
  Button,
  cn,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@lndrstrll/pomuku-ui'

const LANGUAGE_NAME: Record<CvLanguage, string> = { en: 'English', it: 'Italian', es: 'Spanish' }

function coverLetterQuestion(lang: CvLanguage, currentDraft: string, note: string): string {
  const base =
    `Write the body of a cover letter (2-4 short paragraphs) in ${LANGUAGE_NAME[lang]}, tailored to the job ` +
    'description and the candidate profile/evidence given above. Do not include a salutation, sign-off, date, ' +
    'or contact details — those are added separately. Just the body paragraphs.'
  if (!note.trim()) return base
  return currentDraft.trim()
    ? `${base}\nRevise this current draft rather than starting over:\n"""\n${currentDraft.trim()}\n"""\nChange it as follows: ${note.trim()}`
    : `${base}\nAlso: ${note.trim()}`
}

/** What a parent can ask of the section — the guided flow saves a draft left unsaved when moving on. */
export interface CoverLetterHandle {
  /** Saves the body being edited, if it differs from what's stored. Throws when the save fails. */
  saveUnsavedDraft: () => Promise<void>
}

interface VoiceContext {
  voice: string
  cv: string
  evidence: EvidenceItem[]
}

export function CoverLetterSection({
  application,
  onPatchApplication,
  jd: initialJd = '',
  jobHeader = '',
  startWithAi = false,
  onBodySaved,
  ref,
}: {
  application: Application
  onPatchApplication: (id: string, patch: ApplicationPatch) => Promise<Application>
  /** The job description, when one is stored (the guided flow keeps it); otherwise pasted per session. */
  jd?: string
  /** One line of what the job is (company · role · location · contract) put above the JD in the prompt. */
  jobHeader?: string
  /** Open in edit mode with the AI panel showing when there's no letter yet — the guided flow's letter step. */
  startWithAi?: boolean
  onBodySaved?: (lang: CvLanguage, body: string) => void
  ref?: Ref<CoverLetterHandle>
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

  const [showAi, setShowAi] = useState(false)
  const [jd, setJd] = useState(initialJd)
  const [note, setNote] = useState('')
  const [context, setContext] = useState<VoiceContext | null>(null)
  const [evidenceIds, setEvidenceIds] = useState<string[] | null>(null)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    void getProfile().then(setProfile)
  }, [])

  useEffect(() => {
    if (initialJd) setJd(initialJd)
  }, [initialJd])

  useEffect(() => {
    setEditing(false)
    setError(null)
    setShowAi(false)
    setLoading(true)
    Promise.all([readCoverLetterBody(coverLetterBodyPath(application.id, lang)), getCoverLetterTemplate(lang)])
      .then(([b, tpl]) => {
        setBody(b)
        setTemplate(tpl)
        if (startWithAi && !b.trim()) {
          setDraft('')
          setEditing(true)
          setShowAi(true)
        }
      })
      .finally(() => setLoading(false))
  }, [application.id, lang, startWithAi])

  // The voice rules, CV and evidence load once the AI panel or the editor is
  // open — the voice check and the evidence picker both need them.
  useEffect(() => {
    if (!editing && !showAi) return
    let cancelled = false
    void Promise.all([getVoice(), getCv(lang), getEvidence()])
      .then(([voice, cv, evidence]) => {
        if (!cancelled) setContext({ voice, cv, evidence })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [editing, showAi, lang])

  const promptJd = [jobHeader, jd].map((part) => part.trim()).filter(Boolean).join('\n\n')
  const defaultEvidence = useMemo(() => (context ? pickEvidence(context.evidence, promptJd, 3).map((e) => e.id) : []), [context, promptJd])
  const selectedIds = evidenceIds ?? defaultEvidence
  const selectedEvidence = (context?.evidence ?? []).filter((e) => selectedIds.includes(e.id))

  const voiceIssues = useMemo(() => {
    if (!context || !editing || !draft.trim()) return []
    const evidenceText = context.evidence.map((e) => [e.oneLine.en, e.paragraph.en, ...e.metrics].join('\n'))
    return checkVoice(draft, { voice: context.voice, jd: promptJd, sources: [context.cv, JSON.stringify(profile), ...evidenceText] })
  }, [context, editing, draft, promptJd, profile])

  const hasBody = body.trim().length > 0
  const letter = hasBody ? buildCoverLetter(application, profile, body, lang, template) : null

  function startEdit() {
    setDraft(body)
    setEditing(true)
  }

  async function saveDraft(rethrow = false) {
    setBusy(true)
    setError(null)
    try {
      await writeCoverLetterBody(coverLetterBodyPath(application.id, lang), draft)
      setBody(draft)
      setEditing(false)
      setShowAi(false)
      onBodySaved?.(lang, draft)
    } catch (err) {
      setError(String(err))
      if (rethrow) throw err
    } finally {
      setBusy(false)
    }
  }

  useImperativeHandle(ref, () => ({
    saveUnsavedDraft: async () => {
      if (editing && draft.trim() && draft !== body) await saveDraft(true)
    },
  }))

  /** Deletes this language's letter — body and PDF — after a confirm; other languages keep theirs. */
  async function deleteLetter() {
    if (!window.confirm(t('detail.coverLetter.confirmDelete', { language: t(`settings.cv.${lang}`) }))) return
    setBusy(true)
    setError(null)
    try {
      const pdfPath = coverLetterPdfPath(application.id, lang)
      await deleteCoverLetterFiles(coverLetterBodyPath(application.id, lang), pdfPath)
      setBody('')
      if (application.pdfPaths.includes(pdfPath)) {
        await onPatchApplication(application.id, { pdfPaths: application.pdfPaths.filter((p) => p !== pdfPath) })
      }
      onBodySaved?.(lang, '')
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
      downloadBlob(coverLetterPdfFileName(profile.fullName, application.company), blob)
    } catch (err) {
      setError(String(err))
    } finally {
      setPdfBusy(false)
    }
  }

  /** The context bundle both the automatic and manual AI paths send — identical shape to the /generate page's own request. */
  async function buildAiRequest(): Promise<GenerateRequest> {
    let ctx: VoiceContext
    if (context) ctx = context
    else {
      const [voice, cv, evidence] = await Promise.all([getVoice(), getCv(lang), getEvidence()])
      ctx = { voice, cv, evidence }
    }
    const evidence = evidenceIds ? ctx.evidence.filter((e) => evidenceIds.includes(e.id)) : pickEvidence(ctx.evidence, promptJd, 3)
    return {
      jd: promptJd,
      voice: ctx.voice,
      profile,
      cv: ctx.cv,
      evidence,
      questions: [{ text: coverLetterQuestion(lang, draft, note), fewShot: [] }],
    }
  }

  function applyDraft(text: string) {
    setDraft(text)
    setEditing(true)
    setNote('')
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
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditing(false)
                  setShowAi(false)
                }}
              >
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
              {hasBody && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy || pdfBusy}
                  className="text-destructive hover:text-destructive"
                  onClick={() => void deleteLetter()}
                >
                  <TrashIcon />
                  {t('detail.coverLetter.delete')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {editing && showAi && (
        <div className="flex flex-col gap-2.5 rounded-md border border-dashed border-border p-2.5">
          <p className="text-xs text-muted-foreground">{t('detail.coverLetter.aiHint')}</p>
          {!initialJd && (
            <Textarea
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              placeholder={t('detail.coverLetter.aiJdPlaceholder')}
              className="min-h-20 text-sm"
            />
          )}

          {context && context.evidence.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="text-xs text-muted-foreground">{t('detail.coverLetter.evidenceHint')}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedEvidence.map((item) => (
                  <span key={item.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                    <span className="truncate" title={item.paragraph.en || item.oneLine.en}>
                      {item.oneLine.en || item.id}
                    </span>
                    <button
                      type="button"
                      aria-label={t('detail.coverLetter.removeEvidence')}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => setEvidenceIds(selectedIds.filter((id) => id !== item.id))}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
                {selectedEvidence.length === 0 && <span className="text-xs text-muted-foreground">{t('detail.coverLetter.noEvidence')}</span>}
                {adding ? (
                  <Select
                    onValueChange={(id) => {
                      setEvidenceIds([...selectedIds, id])
                      setAdding(false)
                    }}
                  >
                    <SelectTrigger className="h-7 w-64 max-w-full text-xs">
                      <SelectValue placeholder={t('detail.coverLetter.addEvidence')} />
                    </SelectTrigger>
                    <SelectContent>
                      {context.evidence
                        .filter((e) => !selectedIds.includes(e.id))
                        .map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.oneLine.en || e.id}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => setAdding(true)} disabled={selectedIds.length >= context.evidence.length}>
                    <PlusIcon />
                    {t('detail.coverLetter.addEvidence')}
                  </Button>
                )}
              </div>
            </div>
          )}

          {draft.trim() && (
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('detail.coverLetter.notePlaceholder')} className="min-h-12 text-sm" />
          )}

          <AiRunner
            runLabel={draft.trim() && note.trim() ? t('detail.coverLetter.regenerate') : t('detail.coverLetter.generateAi')}
            onRun={async () => {
              const [answer] = await generateAnswers(await buildAiRequest())
              // With no facts about the person the model rightly leaves it empty.
              if (!answer?.trim()) throw new Error(t('detail.coverLetter.emptyDraft'))
              applyDraft(answer)
            }}
            buildPrompt={async () => promptToText(await buildPrompt(await buildAiRequest()))}
            onPaste={(reply) => {
              const [answer] = parsePastedAnswers(reply, 1)
              applyDraft(answer)
            }}
          />
        </div>
      )}

      {editing ? (
        <>
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('detail.coverLetter.placeholder')}
            className="min-h-48 text-sm"
          />
          {context && draft.trim() && (
            <div className="flex flex-col gap-1 text-xs">
              {voiceIssues.length === 0 ? (
                <p className="text-muted-foreground">{t('detail.coverLetter.voiceOk')}</p>
              ) : (
                <>
                  <p className="font-medium text-amber-700 dark:text-amber-400">{t('detail.coverLetter.voiceIssues', { count: voiceIssues.length })}</p>
                  <ul className="list-disc space-y-0.5 pl-4 text-amber-700 dark:text-amber-400">
                    {voiceIssues.map((issue) => (
                      <li key={`${issue.kind}-${issue.match}`}>{t(`detail.coverLetter.issue.${issue.kind}`, { match: issue.match, suggestion: issue.suggestion })}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </>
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
