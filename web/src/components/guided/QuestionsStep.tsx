/**
 * Step 4 of the guided flow: the application form's questions, then their
 * answers.
 *
 * Questions come from the fetched form (an ATS adapter), from pasted text,
 * from screenshots, or typed in — any number at once. Answers are planned in
 * order (form → profile for salary → question bank → AI, see `planAnswers`),
 * the remaining ones generated in one AI call, then reviewed: every answer
 * editable, shape mismatches flagged, and a per-answer choice of how it goes
 * into the question bank.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon, PlusIcon, TrashIcon } from 'lucide-react'
import { buildPrompt, completePrompt, generateAnswers } from '@/api/client'
import type { CvLanguage, EvidenceItem, GenerateRequest, Profile, QuestionBankEntry } from '@/api/types'
import { pickEvidence } from '@/lib/evidenceMatch'
import { parsePastedAnswers } from '@/lib/generateParse'
import {
  answerWarning,
  answersForAi,
  buildQuestionsExtractionPrompt,
  mergeQuestions,
  parseExtractedQuestions,
  planAnswers,
  promptToText,
  questionHint,
  type BankMode,
  type ExtractedQuestion,
  type GuidedAnswer,
} from '@/lib/guidedFlow'
import type { LocalImage } from '@/lib/images'
import { topMatches } from '@/lib/questionBank'
import { AiRunner } from '@/components/guided/AiRunner'
import { TextAndImagesInput } from '@/components/guided/TextAndImagesInput'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export interface QuestionsContext {
  profile: Profile
  bank: QuestionBankEntry[]
  voice: string
  evidence: EvidenceItem[]
  cv: string
}

interface Props {
  context: QuestionsContext | null
  contextError: string | null
  jd: string
  job: { role: string; contractType: string }
  lang: CvLanguage
  questions: ExtractedQuestion[]
  onQuestionsChange: (questions: ExtractedQuestion[]) => void
  answers: GuidedAnswer[] | null
  onAnswersChange: (answers: GuidedAnswer[] | null) => void
  setSalary: boolean
  onSetSalaryChange: (value: boolean) => void
  saving: boolean
  error: string | null
  onBack: () => void
  onSkip: () => void
  onSave: () => void
}

function SourceBadge({ answer }: { answer: GuidedAnswer }) {
  const { t } = useTranslation()
  const tone = answer.source === 'ai' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' : 'bg-muted text-muted-foreground'
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${tone}`}>
      {t(`guided.questions.source.${answer.source}`, { key: answer.note })}
    </span>
  )
}

export function QuestionsStep(props: Props) {
  const { t } = useTranslation()
  const { context, questions, onQuestionsChange, answers, onAnswersChange } = props
  const [pasteText, setPasteText] = useState('')
  const [images, setImages] = useState<LocalImage[]>([])

  const extractionPrompt = () => buildQuestionsExtractionPrompt(pasteText, images.length)

  const [readResult, setReadResult] = useState<{ found: number; added: number; reply: string } | null>(null)

  function addExtracted(reply: string) {
    const extracted = parseExtractedQuestions(reply)
    const merged = mergeQuestions(questions, extracted)
    const added = merged.length - questions.length
    setReadResult({ found: extracted.length, added, reply })
    if (added === 0) return
    onQuestionsChange(merged)
    setPasteText('')
    setImages([])
    onAnswersChange(null)
  }

  function updateQuestion(index: number, patch: Partial<ExtractedQuestion>) {
    onQuestionsChange(questions.map((q, i) => (i === index ? { ...q, ...patch } : q)))
    onAnswersChange(null)
  }

  function startAnswering() {
    if (!context) return
    const asked = questions.filter((q) => q.question.trim())
    onAnswersChange(planAnswers(asked, { bank: context.bank, profile: context.profile, job: props.job, lang: props.lang }))
  }

  function updateAnswer(index: number, patch: Partial<GuidedAnswer>) {
    if (!answers) return
    onAnswersChange(answers.map((a, i) => (i === index ? { ...a, ...patch } : a)))
  }

  const pending = answers ? answersForAi(answers) : []

  function aiRequest(): GenerateRequest {
    if (!context || !answers) throw new Error('not ready')
    return {
      jd: props.jd,
      voice: context.voice,
      profile: context.profile,
      cv: context.cv,
      evidence: pickEvidence(context.evidence, props.jd, 3),
      questions: pending.map((i) => ({
        text: answers[i].question,
        hint: questionHint(answers[i]),
        fewShot: topMatches(context.bank, answers[i].question, 3).map((m) => ({ question: m.entry.question, answer: m.entry.answer })),
      })),
    }
  }

  function fillAiAnswers(generated: string[]) {
    if (!answers) return
    const next = [...answers]
    pending.forEach((index, n) => {
      next[index] = { ...next[index], answer: generated[n] ?? '' }
    })
    onAnswersChange(next)
  }

  const salaryAnswer = answers?.find((a) => a.salary && a.answer.trim())

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t('guided.questions.intro')}</p>
      {props.contextError && <p className="text-sm text-destructive">{props.contextError}</p>}

      {!answers && (
        <>
          {questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('guided.questions.none')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {questions.map((q, index) => (
                <li key={index} className="flex items-start gap-2">
                  <Input value={q.question} onChange={(e) => updateQuestion(index, { question: e.target.value })} className="text-sm" />
                  <Button type="button" variant="ghost" size="icon" aria-label={t('row.delete')} onClick={() => onQuestionsChange(questions.filter((_, i) => i !== index))}>
                    <TrashIcon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => onQuestionsChange([...questions, { question: '', type: 'short', required: false, options: [], answer: '' }])}
          >
            <PlusIcon />
            {t('guided.questions.addQuestion')}
          </Button>

          <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
            <Label>{t('guided.questions.paste')}</Label>
            <TextAndImagesInput
              text={pasteText}
              onTextChange={setPasteText}
              images={images}
              onImagesChange={setImages}
              placeholder={t('guided.questions.pastePlaceholder')}
            />
            <AiRunner
              runLabel={t('guided.questions.read')}
              disabled={!pasteText.trim() && images.length === 0}
              onRun={async () =>
                addExtracted(await completePrompt({ ...extractionPrompt(), images: images.map((i) => i.image), json: true, purpose: 'questions' }))
              }
              buildPrompt={async () => promptToText(extractionPrompt())}
              onPaste={addExtracted}
              promptNote={images.length ? t('guided.questions.attachScreenshots', { count: images.length }) : undefined}
            />
            {readResult && (
              <div className="flex flex-col gap-1 text-xs">
                <p className={readResult.added > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                  {readResult.found === 0
                    ? t('guided.questions.readNone')
                    : readResult.added === 0
                      ? t('guided.questions.readAllListed', { count: readResult.found })
                      : t('guided.questions.readAdded', { count: readResult.added })}
                </p>
                {readResult.added === 0 && (
                  <details>
                    <summary className="cursor-pointer text-muted-foreground">{t('guided.questions.showReply')}</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-muted p-2 whitespace-pre-wrap">{readResult.reply}</pre>
                  </details>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" onClick={props.onBack}>
              {t('guided.back')}
            </Button>
            <Button type="button" variant="outline" onClick={props.onSkip}>
              {t('guided.questions.skip')}
            </Button>
            <Button type="button" disabled={!context || !questions.some((q) => q.question.trim())} onClick={startAnswering}>
              {context ? t('guided.questions.answer') : t('guided.loading')}
            </Button>
          </div>
        </>
      )}

      {answers && (
        <>
          {pending.length > 0 && (
            <div className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
              <p className="text-xs text-muted-foreground">{t('guided.questions.aiNeeded', { count: pending.length })}</p>
              <AiRunner
                runLabel={t('guided.questions.generate', { count: pending.length })}
                onRun={async () => fillAiAnswers(await generateAnswers(aiRequest()))}
                buildPrompt={async () => promptToText(await buildPrompt(aiRequest()))}
                onPaste={(reply) => fillAiAnswers(parsePastedAnswers(reply, pending.length))}
              />
            </div>
          )}

          <ul className="flex flex-col gap-3">
            {answers.map((a, index) => {
              const warning = answerWarning(a)
              return (
                <li key={index} className="flex flex-col gap-2 rounded-lg border border-border/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium">
                      {a.question}
                      {a.required && <span className="ml-1 text-xs font-normal text-muted-foreground">({t('guided.questions.required')})</span>}
                    </p>
                    <SourceBadge answer={a} />
                  </div>
                  {a.source === 'profile' && a.note && <p className="text-xs text-muted-foreground">{a.note}</p>}

                  {a.type === 'yes_no' && (!a.answer.trim() || /^(yes|no|s[iíì])$/i.test(a.answer.trim())) ? (
                    <Select value={/^no$/i.test(a.answer) ? 'No' : /^(yes|s[iíì])$/i.test(a.answer) ? 'Yes' : '__none__'} onValueChange={(v) => updateAnswer(index, { answer: v === '__none__' ? '' : v })}>
                      <SelectTrigger className="w-40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">—</SelectItem>
                        <SelectItem value="Yes">{t('guided.questions.yes')}</SelectItem>
                        <SelectItem value="No">{t('guided.questions.no')}</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : a.type === 'choice' && a.options.length > 0 && (!a.answer.trim() || a.options.includes(a.answer)) ? (
                    <Select value={a.options.includes(a.answer) ? a.answer : '__none__'} onValueChange={(v) => updateAnswer(index, { answer: v === '__none__' ? '' : v })}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">—</SelectItem>
                        {a.options.map((o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Textarea value={a.answer} onChange={(e) => updateAnswer(index, { answer: e.target.value })} className={a.type === 'long' ? 'min-h-28 text-sm' : 'min-h-12 text-sm'} />
                  )}

                  {warning && (
                    <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                      <AlertTriangleIcon className="size-3" />
                      {t(`guided.questions.warning.${warning}`)}
                    </p>
                  )}

                  {a.source !== 'bank' && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{t('guided.questions.bank.label')}</span>
                      <Select value={a.bankMode} onValueChange={(v) => updateAnswer(index, { bankMode: v as BankMode })}>
                        <SelectTrigger className="h-7 w-auto max-w-full text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">{t('guided.questions.bank.new')}</SelectItem>
                          {a.closestId && !a.salary && <SelectItem value="phrasing">{t('guided.questions.bank.phrasing', { key: a.closestKey })}</SelectItem>}
                          <SelectItem value="skip">{t('guided.questions.bank.skip')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {salaryAnswer && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={props.setSalary} onCheckedChange={(v) => props.onSetSalaryChange(v === true)} />
              {t('guided.questions.setSalary', { salary: salaryAnswer.answer })}
            </label>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="ghost" onClick={() => onAnswersChange(null)}>
              {t('guided.questions.editQuestions')}
            </Button>
            <Button type="button" disabled={props.saving} onClick={props.onSave}>
              {props.saving ? t('form.saving') : t('guided.questions.save')}
            </Button>
          </div>
        </>
      )}
      {props.error && <p className="text-sm text-destructive">{props.error}</p>}
    </div>
  )
}
