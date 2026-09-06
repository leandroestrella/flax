/**
 * The guided AI-generation flow: paste a JD, check the pasted
 * questions against the question bank first (no model call for anything
 * already answered — see `lib/questionBank.ts`), and only send genuinely new
 * questions to the backend, which answers all of them in a single call
 * (apps-script/generate.js). Context assembly — which evidence, which past
 * Q&A as few-shot — happens here, client side, and travels with the request.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyIcon, SparklesIcon } from 'lucide-react'
import {
  generateAnswers,
  getCv,
  getEvidence,
  getProfile,
  getQuestionBank,
  getVoice,
  saveQuestionBank,
} from '@/api/client'
import { generateId } from '@/api/ids'
import { CV_LANGUAGES, EMPTY_PROFILE, type CvLanguage, type EvidenceItem, type Profile, type QuestionBankEntry } from '@/api/types'
import { pickEvidence } from '@/lib/evidenceMatch'
import { detectLanguage } from '@/lib/language'
import { matchQuestion, slugifyKey, topMatches, type QuestionMatch } from '@/lib/questionBank'
import { Button } from '@/components/ui/button'
import { LinesInput } from '@/components/ListInput'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

interface CheckedQuestion {
  text: string
  match: QuestionMatch | null
  answer: string
}

export function GeneratePage() {
  const { t } = useTranslation()

  const [jd, setJd] = useState('')
  const [language, setLanguage] = useState<CvLanguage>('en')
  const [cvVariant, setCvVariant] = useState<CvLanguage>('en')
  const [cvVariantTouched, setCvVariantTouched] = useState(false)
  const [questions, setQuestions] = useState<string[]>([])

  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE)
  const [voice, setVoice] = useState('')
  const [cvs, setCvs] = useState<Record<CvLanguage, string>>({ en: '', it: '', es: '' })
  const [evidence, setEvidence] = useState<EvidenceItem[]>([])
  const [questionBank, setQuestionBank] = useState<QuestionBankEntry[]>([])
  const [contextLoaded, setContextLoaded] = useState(false)
  const [contextError, setContextError] = useState<string | null>(null)

  const [checked, setChecked] = useState<CheckedQuestion[] | null>(null)
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function loadContext() {
    setContextError(null)
    try {
      const [p, v, e, q, ...cvContents] = await Promise.all([
        getProfile(),
        getVoice(),
        getEvidence(),
        getQuestionBank(),
        ...CV_LANGUAGES.map((lang) => getCv(lang)),
      ])
      setProfile(p)
      setVoice(v)
      setEvidence(e)
      setQuestionBank(q)
      setCvs(Object.fromEntries(CV_LANGUAGES.map((lang, i) => [lang, cvContents[i]])) as Record<CvLanguage, string>)
      setContextLoaded(true)
    } catch (err) {
      setContextError(String(err))
    }
  }

  function handleJdChange(next: string) {
    setJd(next)
    if (!next.trim()) return
    const detected = detectLanguage(next)
    setLanguage(detected)
    if (!cvVariantTouched) setCvVariant(detected)
  }

  function checkQuestions() {
    setChecked(
      questions
        .filter((q) => q.trim())
        .map((text) => ({ text, match: matchQuestion(questionBank, text), answer: '' }))
        .map((c) => ({ ...c, answer: c.match ? c.match.entry.answer : '' })),
    )
    setGenerateError(null)
  }

  function updateAnswer(index: number, answer: string) {
    setChecked((prev) => (prev ? prev.map((c, i) => (i === index ? { ...c, answer } : c)) : prev))
  }

  const newIndexes = useMemo(() => (checked ? checked.flatMap((c, i) => (c.match ? [] : [i])) : []), [checked])

  async function handleGenerate() {
    if (!checked || newIndexes.length === 0) return
    setGenerating(true)
    setGenerateError(null)
    try {
      const pickedEvidence = pickEvidence(evidence, jd, 3)
      const cv = cvs[cvVariant] || ''
      const answers = await generateAnswers({
        jd,
        voice,
        profile,
        cv,
        evidence: pickedEvidence,
        questions: newIndexes.map((i) => ({
          text: checked[i].text,
          fewShot: topMatches(questionBank, checked[i].text, 3).map((m) => ({
            question: m.entry.question,
            answer: m.entry.answer,
          })),
        })),
      })
      setChecked((prev) => {
        if (!prev) return prev
        const next = [...prev]
        newIndexes.forEach((i, n) => {
          next[i] = { ...next[i], answer: answers[n] ?? next[i].answer }
        })
        return next
      })
    } catch (err) {
      setGenerateError(String(err))
    } finally {
      setGenerating(false)
    }
  }

  async function handleSaveToBank() {
    if (!checked) return
    setSaving(true)
    try {
      let next = questionBank
      for (const c of checked) {
        if (!c.answer.trim()) continue
        if (c.match) {
          if (c.answer === c.match.entry.answer) continue
          next = next.map((entry) => (entry.id === c.match!.entry.id ? { ...entry, answer: c.answer, updatedAt: new Date().toISOString() } : entry))
        } else {
          const used = new Set(next.map((entry) => entry.id))
          next = [
            ...next,
            {
              id: generateId('QST', used),
              key: slugifyKey(c.text),
              question: c.text,
              variants: [c.text],
              answer: c.answer,
              tags: [],
              updatedAt: new Date().toISOString(),
            },
          ]
        }
      }
      await saveQuestionBank(next)
      setQuestionBank(next)
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Clipboard access can be denied by the browser; the text is still
      // selectable/editable in the textarea, so this is a soft failure.
    }
  }

  if (!contextLoaded) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
        <h2 className="text-base font-semibold">{t('generate.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('generate.intro')}</p>
        {contextError && <p className="text-sm text-destructive">{contextError}</p>}
        <Button type="button" onClick={() => void loadContext()} className="self-start">
          <SparklesIcon />
          {t('generate.start')}
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h2 className="text-base font-semibold">{t('generate.title')}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{t('generate.intro')}</p>

      <div className="flex flex-col gap-1.5">
        <Label>{t('generate.jd')}</Label>
        <Textarea
          value={jd}
          onChange={(e) => handleJdChange(e.target.value)}
          placeholder={t('generate.placeholder.jd')}
          className="min-h-32"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label>{t('generate.language')}</Label>
          <Select value={language} onValueChange={(v) => setLanguage(v as CvLanguage)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CV_LANGUAGES.map((lang) => (
                <SelectItem key={lang} value={lang}>
                  {t(`settings.cv.${lang}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>{t('generate.cvVariant')}</Label>
          <Select
            value={cvVariant}
            onValueChange={(v) => {
              setCvVariant(v as CvLanguage)
              setCvVariantTouched(true)
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CV_LANGUAGES.map((lang) => (
                <SelectItem key={lang} value={lang}>
                  {t(`settings.cv.${lang}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label>{t('generate.questions')}</Label>
        <p className="text-xs text-muted-foreground">{t('generate.questionsHint')}</p>
        <LinesInput value={questions} onChange={setQuestions} placeholder={t('generate.placeholder.questions')} className="min-h-24" />
      </div>

      <Button type="button" variant="outline" onClick={checkQuestions} disabled={questions.filter((q) => q.trim()).length === 0} className="self-start">
        {t('generate.checkQuestions')}
      </Button>

      {checked && (
        <div className="flex flex-col gap-3">
          {checked.map((c, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{c.text}</p>
                {c.match ? (
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                    {t('generate.matches', { key: c.match.entry.key })}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400">
                    {t('generate.new')}
                  </span>
                )}
              </div>
              <Textarea
                value={c.answer}
                onChange={(e) => updateAnswer(i, e.target.value)}
                placeholder={t('generate.placeholder.answer')}
                className="min-h-20"
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => void copy(c.answer)} disabled={!c.answer} className="self-start">
                <CopyIcon />
                {t('generate.copy')}
              </Button>
            </div>
          ))}

          <div className="flex flex-wrap gap-2">
            {newIndexes.length > 0 && (
              <Button type="button" onClick={() => void handleGenerate()} disabled={generating}>
                <SparklesIcon />
                {generating ? t('generate.generating') : t('generate.generate', { count: newIndexes.length })}
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => void handleSaveToBank()} disabled={saving}>
              {saving ? t('form.saving') : t('generate.saveToBank')}
            </Button>
          </div>

          {generateError && <p className="text-sm text-destructive">{generateError}</p>}
        </div>
      )}
    </div>
  )
}
