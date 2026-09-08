/**
 * Editor for the memory stores (profile.json, evidence.json, questions.json,
 * voice.md, cv_*.md) that live on cPanel under private/memory/.
 * See docs/memory-stores.md.
 *
 * Each store is fetched when its tab is first opened, not all at once. Apps
 * Script serialises a user's executions, so firing every store in parallel
 * queues them rather than overlapping them: the imported question bank is a
 * few hundred KB, and behind six other requests it pushed the whole page past
 * the fetch timeout. One tab is one request, and a store that fails takes only
 * its own tab down.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  getAppSettings,
  getCoverLetterTemplate,
  getCv,
  getEvidence,
  getProfile,
  getQuestionBank,
  getVoice,
  saveAppSettings,
  saveCoverLetterTemplate,
  saveCv,
  saveEvidence,
  saveProfile,
  saveQuestionBank,
  saveVoice,
} from '@/api/client'
import {
  CV_LANGUAGES,
  EMPTY_PROFILE,
  type AppSettings,
  type CvLanguage,
  type EvidenceItem,
  type Profile,
  type QuestionBankEntry,
} from '@/api/types'
import { defaultAppSettings } from '@/lib/activity'
import { useApplications } from '@/api/ApplicationsProvider'
import { Button } from '@/components/ui/button'
import { ProfileEditor } from '@/components/settings/ProfileEditor'
import { EvidenceEditor } from '@/components/settings/EvidenceEditor'
import { QuestionBankEditor } from '@/components/settings/QuestionBankEditor'
import { VoiceEditor } from '@/components/settings/VoiceEditor'
import { CvEditor } from '@/components/settings/CvEditor'
import { CoverLetterTemplateEditor } from '@/components/settings/CoverLetterTemplateEditor'
import { ReminderSettingsEditor } from '@/components/settings/ReminderSettingsEditor'
import { cn } from 'cn'

const TABS = ['profile', 'evidence', 'questionBank', 'voice', 'cv', 'coverLetterTemplate', 'reminders'] as const
type Tab = (typeof TABS)[number]

export function SettingsPage() {
  const { t } = useTranslation()
  const { reloadSettings } = useApplications()
  const [tab, setTab] = useState<Tab>('profile')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE)
  const [evidence, setEvidence] = useState<EvidenceItem[]>([])
  const [questionBank, setQuestionBank] = useState<QuestionBankEntry[]>([])
  const [voice, setVoice] = useState('')
  const [cvs, setCvs] = useState<Record<CvLanguage, string>>({ en: '', it: '', es: '' })
  const [coverLetterTemplates, setCoverLetterTemplates] = useState<Record<CvLanguage, string>>({ en: '', it: '', es: '' })
  const [reminders, setReminders] = useState<AppSettings>(defaultAppSettings())
  // Which tabs have already been fetched, so switching back is instant and a
  // save is never overwritten by a refetch.
  const [loaded, setLoaded] = useState<Partial<Record<Tab, boolean>>>({})

  useEffect(() => {
    if (loaded[tab]) {
      setLoading(false)
      setError(null)
      return
    }
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        switch (tab) {
          case 'profile':
            setProfile(await getProfile())
            break
          case 'evidence':
            setEvidence(await getEvidence())
            break
          case 'questionBank':
            setQuestionBank(await getQuestionBank())
            break
          case 'voice':
            setVoice(await getVoice())
            break
          case 'cv': {
            // The three CVs are one tab, so they are the one place several
            // reads still belong together.
            const contents = await Promise.all(CV_LANGUAGES.map((lang) => getCv(lang)))
            if (cancelled) return
            setCvs(Object.fromEntries(CV_LANGUAGES.map((lang, i) => [lang, contents[i]])) as Record<CvLanguage, string>)
            break
          }
          case 'coverLetterTemplate': {
            const contents = await Promise.all(CV_LANGUAGES.map((lang) => getCoverLetterTemplate(lang)))
            if (cancelled) return
            setCoverLetterTemplates(Object.fromEntries(CV_LANGUAGES.map((lang, i) => [lang, contents[i]])) as Record<CvLanguage, string>)
            break
          }
          case 'reminders':
            setReminders(await getAppSettings())
            break
        }
        if (!cancelled) setLoaded((prev) => ({ ...prev, [tab]: true }))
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
  }, [tab, loaded])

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

  async function handleSaveCoverLetterTemplate(lang: CvLanguage, next: string) {
    await saveCoverLetterTemplate(lang, next)
    setCoverLetterTemplates((prev) => ({ ...prev, [lang]: next }))
  }

  async function handleSaveReminders(next: AppSettings) {
    await saveAppSettings(next)
    setReminders(next)
    // The list page holds its own copy (loaded once, for the ghosting/follow-up
    // badges) — without this it would keep showing the old thresholds until reload.
    await reloadSettings()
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
          {tab === 'coverLetterTemplate' && (
            <CoverLetterTemplateEditor value={coverLetterTemplates} onSave={handleSaveCoverLetterTemplate} />
          )}
          {tab === 'reminders' && <ReminderSettingsEditor value={reminders} onSave={handleSaveReminders} />}
        </>
      )}
    </div>
  )
}
