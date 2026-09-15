/**
 * The guided application flow: from a job posting link to a finished
 * application, in six steps — the URLs, fetching the posting, reviewing the
 * details (saved as a Draft), the form's questions and their answers, the
 * letter, and whether it was submitted. See `lib/guidedFlow.ts` for the
 * logic behind each step.
 *
 * `/applications/guided` starts a new one; `/applications/guided?id=<id>`
 * reopens a draft at the step where it stopped, from the progress stored in
 * `guided/<id>.json` (or at the review step when it has none).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon, CheckCircle2Icon, CircleIcon, ExternalLinkIcon, XCircleIcon } from 'lucide-react'
import {
  fetchJobPostings,
  getCv,
  getEvidence,
  getGuidedState,
  getProfile,
  getQuestionBank,
  getVoice,
  readCoverLetterBody,
  saveGuidedState,
  saveQuestionBank,
} from '@/api/client'
import { generateId } from '@/api/ids'
import { useApplications } from '@/api/ApplicationsProvider'
import { CV_LANGUAGES, type Application, type CvLanguage, type JobPosting } from '@/api/types'
import { todayDateString } from '@/lib/activity'
import { EMPTY_FORM, toFormState, toManagedFields, toNewApplication, type FormState } from '@/lib/applicationForm'
import { coverLetterBodyPath, defaultCoverLetterLanguage } from '@/lib/coverLetter'
import {
  GUIDED_STEP_COUNT,
  applyAnswersToBank,
  detectConflicts,
  fieldsFromPostings,
  jobHeaderLine,
  looksLikeDifferentJobs,
  mergePostings,
  newGuidedState,
  resumeStep,
  sourceLabel,
  type ExtractedQuestion,
  type GuidedAnswer,
  type GuidedState,
  type GuidedStep,
} from '@/lib/guidedFlow'
import { salaryColumnsFromText } from '@/lib/salary'
import { isSafeHttpUrl } from '@/lib/url'
import { CoverLetterSection, type CoverLetterHandle } from '@/components/CoverLetterSection'
import { QuestionsStep, type QuestionsContext } from '@/components/guided/QuestionsStep'
import { ReviewStep } from '@/components/guided/ReviewStep'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function StepHeader({ step }: { step: GuidedStep }) {
  const { t } = useTranslation()
  return (
    <ol className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {Array.from({ length: GUIDED_STEP_COUNT }, (_, i) => (i + 1) as GuidedStep).map((n) => (
        <li key={n} className={n === step ? 'font-medium text-foreground' : n < step ? 'text-muted-foreground' : 'text-muted-foreground/60'}>
          {n}. {t(`guided.stepNames.${n}`)}
        </li>
      ))}
    </ol>
  )
}

function questionsFromAnswers(answers: GuidedAnswer[]): ExtractedQuestion[] {
  return answers.map(({ question, type, required, options }) => ({ question, type, required, options, answer: '' }))
}

export function GuidedApplicationPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const resumeId = params.get('id')
  const { create, update, getApplication, loading: applicationsLoading } = useApplications()

  const [step, setStep] = useState<GuidedStep>(1)
  const [resuming, setResuming] = useState(Boolean(resumeId))
  const [resumeError, setResumeError] = useState<string | null>(null)

  const [urlPrimary, setUrlPrimary] = useState('')
  const [urlSecondary, setUrlSecondary] = useState('')
  const [fetching, setFetching] = useState(false)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [postings, setPostings] = useState<JobPosting[]>([])

  const [jd, setJd] = useState('')
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [notes, setNotes] = useState<string[]>([])
  const [application, setApplication] = useState<Application | null>(null)
  const [guided, setGuided] = useState<GuidedState | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [context, setContext] = useState<QuestionsContext | null>(null)
  const [contextError, setContextError] = useState<string | null>(null)
  const [questions, setQuestions] = useState<ExtractedQuestion[]>([])
  const [answers, setAnswers] = useState<GuidedAnswer[] | null>(null)
  const [setSalary, setSetSalary] = useState(true)
  const [letterSaved, setLetterSaved] = useState(false)

  const merged = useMemo(() => mergePostings(postings), [postings])
  const conflicts = useMemo(() => detectConflicts(postings), [postings])
  const differentJobs = useMemo(() => looksLikeDifferentJobs(postings), [postings])
  const lang: CvLanguage = (CV_LANGUAGES as readonly string[]).includes(form.language) ? (form.language as CvLanguage) : 'en'

  // Reopening a draft: its details, then its stored progress. Once only —
  // saving later steps updates the shared applications list, which must not
  // rerun this and throw the flow back to the stored step.
  const resumed = useRef(false)
  const letterRef = useRef<CoverLetterHandle>(null)
  useEffect(() => {
    if (!resumeId || applicationsLoading || resumed.current) return
    resumed.current = true
    const app = getApplication(resumeId)
    if (!app) {
      setResumeError(t('guided.notFound'))
      setResuming(false)
      return
    }
    void getGuidedState(resumeId)
      .then((state) => {
        setApplication(app)
        setForm(toFormState(app))
        setSetSalary(!app.salaryAsked.trim())
        setUrlPrimary(app.urlPrimary)
        setUrlSecondary(app.urlSecondary)
        const current = state ?? newGuidedState(app.id, new Date().toISOString())
        setGuided(current)
        setJd(current.jd)
        setPostings(current.postings)
        setNotes(current.notes)
        if (current.answers.length) {
          setQuestions(questionsFromAnswers(current.answers))
          setAnswers(current.answers)
        } else {
          setQuestions(mergePostings(current.postings).questions.map((q) => ({ ...q, answer: '' })))
        }
        setStep(resumeStep(state))
      })
      .catch((err) => setResumeError(String(err)))
      .finally(() => setResuming(false))
  }, [resumeId, applicationsLoading, getApplication, t])

  // Step 4 needs the profile, question bank, voice, evidence and CV.
  useEffect(() => {
    if (step !== 4 || context) return
    Promise.all([getProfile(), getQuestionBank(), getVoice(), getEvidence(), getCv(lang)])
      .then(([profile, bank, voice, evidence, cv]) => setContext({ profile, bank, voice, evidence, cv }))
      .catch((err) => setContextError(String(err)))
  }, [step, context, lang])

  // Step 6 reports whether a letter exists, including one written before this visit.
  useEffect(() => {
    if (step !== 6 || !application) return
    void readCoverLetterBody(coverLetterBodyPath(application.id, defaultCoverLetterLanguage(application)))
      .then((body) => setLetterSaved(body.trim().length > 0))
      .catch(() => {})
  }, [step, application])

  async function persist(patch: Partial<GuidedState>, app: Application = application!) {
    const next: GuidedState = { ...(guided ?? newGuidedState(app.id, '')), ...patch, applicationId: app.id }
    setGuided(next)
    await saveGuidedState(next)
    return next
  }

  /** Takes fetched postings as the flow's source: the description, the form's questions and the fields they state. */
  function applyPostings(fetched: JobPosting[], urls: string[]) {
    setPostings(fetched)
    const mergedNow = mergePostings(fetched)
    const fields = fieldsFromPostings(fetched, mergedNow.jd)
    setJd(mergedNow.jd)
    setQuestions(mergedNow.questions.map((q) => ({ ...q, answer: '' })))
    setUrlPrimary(urls[0] ?? '')
    setUrlSecondary(urls[1] ?? '')
    setForm((prev) => ({
      ...prev,
      urlPrimary: urls[0] ?? '',
      urlSecondary: urls[1] ?? '',
      company: fields.company || prev.company,
      role: fields.role || prev.role,
      location: fields.location || prev.location,
      workMode: fields.workMode || prev.workMode,
      contractType: fields.contractType || prev.contractType,
      language: fields.language || prev.language,
    }))
  }

  /** Drops the other links when they turned out to be a different job. */
  function keepOnly(posting: JobPosting) {
    setForm((prev) => ({ ...prev, company: '', role: '', location: '', workMode: '', contractType: '' }))
    applyPostings([posting], [posting.url])
  }

  async function handleFetch() {
    setStep(2)
    setFetching(true)
    setFetchError(null)
    try {
      const urls = [urlPrimary, urlSecondary].map((u) => u.trim()).filter(Boolean)
      applyPostings(await fetchJobPostings(urls), urls)
    } catch (err) {
      setFetchError(String(err))
    } finally {
      setFetching(false)
    }
  }

  function handlePasteInstead() {
    setForm((prev) => ({ ...prev, urlPrimary: urlPrimary.trim(), urlSecondary: urlSecondary.trim() }))
    setStep(3)
  }

  async function handleSaveDraft() {
    setSaving(true)
    setSaveError(null)
    try {
      const app = application ? await update(application.id, toManagedFields(form)) : await create({ ...toNewApplication(form), status: 'Draft' })
      setApplication(app)
      setSetSalary(!app.salaryAsked.trim())
      await persist({ step: Math.max(4, guided?.step ?? 4) as GuidedStep, jd, postings, notes }, app)
      setStep(4)
    } catch (err) {
      setSaveError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleSkipQuestions() {
    if (!application) return
    setSaving(true)
    setSaveError(null)
    try {
      await persist({ step: 5, questionsSkipped: true })
      setStep(5)
    } catch (err) {
      setSaveError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveAnswers() {
    if (!application || !answers || !context) return
    setSaving(true)
    setSaveError(null)
    try {
      const now = new Date().toISOString()
      const nextBank = applyAnswersToBank(context.bank, answers, now, (used) => generateId('QST', used))
      if (nextBank !== context.bank && JSON.stringify(nextBank) !== JSON.stringify(context.bank)) {
        await saveQuestionBank(nextBank)
        setContext({ ...context, bank: nextBank })
      }
      const salary = answers.find((a) => a.salary && a.answer.trim())
      const existing = application.screeningQA.filter((qa) => !answers.some((a) => a.question === qa.question))
      const patch = {
        screeningQA: [...existing, ...answers.filter((a) => a.question.trim()).map((a) => ({ question: a.question, answer: a.answer }))],
        ...(salary && setSalary ? { salaryAsked: salary.answer, ...salaryColumnsFromText(salary.answer) } : {}),
      }
      const app = await update(application.id, patch)
      setApplication(app)
      setForm(toFormState(app))
      await persist({ step: 5, answers, questionsSkipped: false })
      setStep(5)
    } catch (err) {
      setSaveError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function goToSubmit(letterSkipped: boolean) {
    setSaving(true)
    setSaveError(null)
    try {
      // Continuing keeps a generated or edited letter that was never saved;
      // skipping means not wanting one, so an unsaved draft is dropped.
      if (!letterSkipped) await letterRef.current?.saveUnsavedDraft()
      await persist({ step: 6, letterSkipped })
      setStep(6)
    } catch (err) {
      setSaveError(String(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleSubmitted(applied: boolean) {
    if (!application) return
    setSaving(true)
    setSaveError(null)
    try {
      if (applied) {
        await update(application.id, { status: 'Applied', appliedAt: application.appliedAt || todayDateString() })
      }
      await persist({ step: 6, submitted: applied })
      void navigate(`/applications/${application.id}`)
    } catch (err) {
      setSaveError(String(err))
      setSaving(false)
    }
  }

  const formUrl = [application?.urlSecondary, application?.urlPrimary].find((u) => u && isSafeHttpUrl(u))

  if (resuming) {
    return <p className="p-4 text-sm text-muted-foreground">{t('guided.loading')}</p>
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h2 className="text-base font-semibold">{application ? `${t('guided.title')}: ${application.company} · ${application.role}` : t('guided.title')}</h2>
      {step === 1 && <p className="text-sm leading-relaxed text-muted-foreground">{t('guided.intro')}</p>}
      <StepHeader step={step} />
      {resumeError && <p className="text-sm text-destructive">{resumeError}</p>}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="g-url-primary">{t('guided.urls.primary')}</Label>
            <Input id="g-url-primary" type="url" value={urlPrimary} onChange={(e) => setUrlPrimary(e.target.value)} placeholder="https://" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="g-url-secondary">{t('guided.urls.secondary')}</Label>
            <Input id="g-url-secondary" type="url" value={urlSecondary} onChange={(e) => setUrlSecondary(e.target.value)} placeholder="https://" />
            <p className="text-xs text-muted-foreground">{t('guided.urls.secondaryHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!isSafeHttpUrl(urlPrimary.trim())} onClick={() => void handleFetch()}>
              {t('guided.urls.fetch')}
            </Button>
            <Button type="button" variant="ghost" onClick={handlePasteInstead}>
              {t('guided.urls.pasteInstead')}
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-3">
          {fetching ? (
            <p className="text-sm text-muted-foreground">{t('guided.fetch.fetching')}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {postings.map((p) => (
                  <li key={p.url} className="flex items-start gap-2 text-sm">
                    {p.found ? <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <XCircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                    <div className="min-w-0">
                      <p className="font-medium">{sourceLabel(p)}</p>
                      <p className="text-xs break-all text-muted-foreground">{p.url}</p>
                      <p className="text-xs">
                        {p.found ? t('guided.fetch.found', { count: p.description.length }) : t('guided.fetch.notFound', { error: p.error })}
                        {p.found && p.questions.length > 0 && ` · ${t('guided.fetch.questionsFound', { count: p.questions.length })}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              {differentJobs ? (
                <div className="flex flex-col gap-2 rounded-md bg-amber-500/10 p-2.5 text-sm text-amber-800 dark:text-amber-300">
                  <p className="flex items-center gap-1 font-medium">
                    <AlertTriangleIcon className="size-3.5" />
                    {t('guided.fetch.differentJobs')}
                  </p>
                  <ul className="list-disc pl-5">
                    {merged.found.map((p) => (
                      <li key={p.url}>
                        {[p.company, p.title, p.location].filter(Boolean).join(' · ')} ({sourceLabel(p)})
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    {merged.found.map((p) => (
                      <Button key={p.url} type="button" size="sm" variant="outline" onClick={() => keepOnly(p)}>
                        {t('guided.fetch.keepOnly', { job: [p.company, p.title].filter(Boolean).join(' · ') || sourceLabel(p) })}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                merged.found.length > 1 && !merged.jd.startsWith('[') && <p className="text-xs text-muted-foreground">{t('guided.fetch.sameText')}</p>
              )}
              {merged.found.length === 0 && <p className="text-sm">{t('guided.fetch.noneFound')}</p>}
              {merged.jd && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">{t('guided.fetch.showText')}</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{merged.jd}</pre>
                </details>
              )}
              {fetchError && <p className="text-sm text-destructive">{fetchError}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                  {t('guided.back')}
                </Button>
                <Button type="button" variant="outline" onClick={() => void handleFetch()}>
                  {t('guided.fetch.retry')}
                </Button>
                <Button type="button" onClick={() => setStep(3)}>
                  {t('guided.continue')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {step === 3 && (
        <ReviewStep
          form={form}
          onFormChange={setForm}
          jd={jd}
          onJdChange={setJd}
          postings={postings}
          conflicts={conflicts}
          differentJobs={differentJobs}
          notes={notes}
          onNotesChange={setNotes}
          saving={saving}
          error={saveError}
          onBack={() => setStep(postings.length ? 2 : 1)}
          onSave={() => void handleSaveDraft()}
        />
      )}

      {step === 4 && (
        <QuestionsStep
          context={context}
          contextError={contextError}
          jd={jd}
          job={{ role: form.role, contractType: form.contractType }}
          lang={lang}
          questions={questions}
          onQuestionsChange={setQuestions}
          answers={answers}
          onAnswersChange={setAnswers}
          setSalary={setSalary}
          onSetSalaryChange={setSetSalary}
          saving={saving}
          error={saveError}
          onBack={() => setStep(3)}
          onSkip={() => void handleSkipQuestions()}
          onSave={() => void handleSaveAnswers()}
        />
      )}

      {step === 5 && application && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t('guided.letter.intro')}</p>
          {merged.hasCoverLetterField === false && <p className="rounded-md bg-muted p-2.5 text-sm">{t('guided.letter.noField')}</p>}
          <CoverLetterSection
            ref={letterRef}
            application={application}
            onPatchApplication={async (id, patch) => {
              const app = await update(id, patch)
              setApplication(app)
              return app
            }}
            jd={jd}
            jobHeader={jobHeaderLine(form)}
            startWithAi
            onBodySaved={(_, body) => setLetterSaved(body.trim().length > 0)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={() => setStep(4)}>
              {t('guided.back')}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => void goToSubmit(true)}>
              {t('guided.letter.skip')}
            </Button>
            <Button type="button" disabled={saving} onClick={() => void goToSubmit(false)}>
              {t('guided.continue')}
            </Button>
          </div>
          {saveError && <p className="text-sm text-destructive">{saveError}</p>}
        </div>
      )}

      {step === 6 && application && (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-1.5 text-sm">
            <li className="flex items-center gap-2">
              <CheckCircle2Icon className="size-4 text-emerald-600" />
              {t('guided.submit.details')}
            </li>
            <li className="flex items-center gap-2">
              {application.screeningQA.length > 0 ? <CheckCircle2Icon className="size-4 text-emerald-600" /> : <CircleIcon className="size-4 text-muted-foreground" />}
              {application.screeningQA.length > 0 ? t('guided.submit.questions', { count: application.screeningQA.length }) : t('guided.submit.noQuestions')}
            </li>
            <li className="flex items-center gap-2">
              {letterSaved ? <CheckCircle2Icon className="size-4 text-emerald-600" /> : <CircleIcon className="size-4 text-muted-foreground" />}
              {letterSaved ? t('guided.submit.letterSaved') : guided?.letterSkipped ? t('guided.submit.letterSkipped') : t('guided.submit.letterMissing')}
            </li>
            <li className="flex items-center gap-2">
              {application.pdfPaths.length > 0 ? <CheckCircle2Icon className="size-4 text-emerald-600" /> : <CircleIcon className="size-4 text-muted-foreground" />}
              {application.pdfPaths.length > 0 ? t('guided.submit.pdf') : t('guided.submit.noPdf')}
            </li>
          </ul>

          {formUrl && (
            <a href={formUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-start text-sm text-primary hover:underline">
              <ExternalLinkIcon className="size-3.5" />
              {t('guided.submit.openForm')}
            </a>
          )}

          <p className="text-sm font-medium">{t('guided.submit.question')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" onClick={() => setStep(5)}>
              {t('guided.back')}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => void handleSubmitted(false)}>
              {t('guided.submit.notYet')}
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSubmitted(true)}>
              {t('guided.submit.applied')}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('guided.submit.appliedHint')}</p>
          {saveError && <p className="text-sm text-destructive">{saveError}</p>}
        </div>
      )}
    </div>
  )
}
