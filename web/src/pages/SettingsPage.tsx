/**
 * Editor for the four memory stores (profile.json, evidence.json, voice.md,
 * cv_*.md) that live on cPanel under private/memory/. See docs/memory-stores.md.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getCv,
  getEvidence,
  getProfile,
  getQuestionBank,
  getVoice,
  saveCv,
  saveEvidence,
  saveProfile,
  saveQuestionBank,
  saveVoice,
} from '@/api/client'
import {
  CV_LANGUAGES,
  EMPTY_PROFILE,
  type CvLanguage,
  type EvidenceItem,
  type Profile,
  type QuestionBankEntry,
} from '@/api/types'
import { Button } from '@/components/ui/button'
import { ProfileEditor } from '@/components/settings/ProfileEditor'
import { EvidenceEditor } from '@/components/settings/EvidenceEditor'
import { QuestionBankEditor } from '@/components/settings/QuestionBankEditor'
import { VoiceEditor } from '@/components/settings/VoiceEditor'
import { CvEditor } from '@/components/settings/CvEditor'
import { cn } from 'cn'

const TABS = ['profile', 'evidence', 'questionBank', 'voice', 'cv'] as const
type Tab = (typeof TABS)[number]

export function SettingsPage() {
  const { t } = useTranslation()
  const [tab, setTab] = useState<Tab>('profile')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE)
  const [evidence, setEvidence] = useState<EvidenceItem[]>([])
  const [questionBank, setQuestionBank] = useState<QuestionBankEntry[]>([])
  const [voice, setVoice] = useState('')
  const [cvs, setCvs] = useState<Record<CvLanguage, string>>({ en: '', it: '', es: '' })

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [p, e, q, v, ...cvContents] = await Promise.all([
          getProfile(),
          getEvidence(),
          getQuestionBank(),
          getVoice(),
          ...CV_LANGUAGES.map((lang) => getCv(lang)),
        ])
        if (cancelled) return
        setProfile(p)
        setEvidence(e)
        setQuestionBank(q)
        setVoice(v)
        setCvs(Object.fromEntries(CV_LANGUAGES.map((lang, i) => [lang, cvContents[i]])) as Record<CvLanguage, string>)
      } catch (err) {
        if (!cancelled) setError(String(err))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSaveProfile(next: Profile) {
    await saveProfile(next)
    setProfile(next)
  }

  async function handleSaveEvidence(next: EvidenceItem[]) {
    await saveEvidence(next)
    setEvidence(next)
  }

  async function handleSaveQuestionBank(next: QuestionBankEntry[]) {
    await saveQuestionBank(next)
    setQuestionBank(next)
  }

  async function handleSaveVoice(next: string) {
    await saveVoice(next)
    setVoice(next)
  }

  async function handleSaveCv(lang: CvLanguage, next: string) {
    await saveCv(lang, next)
    setCvs((prev) => ({ ...prev, [lang]: next }))
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 p-3 sm:p-4">
      <h2 className="text-base font-semibold">{t('settings.title')}</h2>

      <div className="flex gap-1 border-b border-border/60 pb-2">
        {TABS.map((key) => (
          <Button
            key={key}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTab(key)}
            className={cn(tab === key && 'bg-muted text-foreground')}
          >
            {t(`settings.tab.${key}`)}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <p className="text-sm leading-relaxed text-muted-foreground">{t(`settings.intro.${tab}`)}</p>
        <p className="text-xs text-muted-foreground/70">{t('settings.sample')}</p>
      </div>

      {loading && <p className="text-sm text-muted-foreground">{t('list.loading')}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {!loading && !error && (
        <>
          {tab === 'profile' && <ProfileEditor value={profile} onSave={handleSaveProfile} />}
          {tab === 'evidence' && <EvidenceEditor value={evidence} onSave={handleSaveEvidence} />}
          {tab === 'questionBank' && <QuestionBankEditor value={questionBank} onSave={handleSaveQuestionBank} />}
          {tab === 'voice' && <VoiceEditor value={voice} onSave={handleSaveVoice} />}
          {tab === 'cv' && <CvEditor value={cvs} onSave={handleSaveCv} />}
        </>
      )}
    </div>
  )
}
