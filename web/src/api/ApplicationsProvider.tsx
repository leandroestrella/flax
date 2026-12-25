/**
 * One shared load of the applications list, plus the list view's own state.
 *
 * Both live above the routes on purpose. The list and the detail page read the
 * same cache, so opening an application costs no round trip and the list is
 * already rendered at full height when you come back — which is what lets the
 * browser restore its scroll position. The filters and the expanded status
 * group live here for the same reason: a per-page hook would reset them on
 * every navigation. In memory only, so a full reload still opens on the
 * default (every group collapsed).
 *
 * Mirrors `georgie`'s `CatalogProvider`: load once, mutate the cache in place
 * after a write rather than refetching the whole list.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { addApplication, deleteApplication, getApplications, getAppSettings, getInterviews, OutdatedError, updateApplication } from './client'
import {
  APPLICATION_STATUSES,
  type Application,
  type ApplicationPatch,
  type ApplicationStatus,
  type AppSettings,
  type Interview,
  type NewApplication,
} from './types'
import { defaultAppSettings } from '@/lib/activity'
import { useAuth } from '@/auth/AuthProvider'

interface ApplicationsContextValue {
  applications: Application[]
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  getApplication: (id: string) => Application | undefined
  create: (input: NewApplication) => Promise<Application>
  update: (id: string, patch: ApplicationPatch) => Promise<Application>
  remove: (id: string) => Promise<void>

  // Loaded once alongside the list — the ghosting suggestion, the follow-up
  // nudge and the "due" section all read these without their own fetch.
  interviews: Interview[]
  settings: AppSettings
  /** Re-reads settings.json — call after saving thresholds in Settings, since that page holds its own copy. */
  reloadSettings: () => Promise<void>

  // The list view's state, kept across navigation to a detail page and back.
  query: string
  setQuery: (query: string) => void
  statusFilter: ApplicationStatus | 'all'
  setStatusFilter: (status: ApplicationStatus | 'all') => void
  collapsed: Set<ApplicationStatus>
  toggleGroup: (status: ApplicationStatus) => void
}

const ApplicationsContext = createContext<ApplicationsContextValue | null>(null)

export function ApplicationsProvider({ children }: { children: ReactNode }) {
  const { locked, demo } = useAuth()
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [interviews, setInterviews] = useState<Interview[]>([])
  const [settings, setSettings] = useState<AppSettings>(defaultAppSettings())

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all')
  // Every group starts collapsed: the page opens as a per-status summary and
  // you expand the one you came for, rather than scrolling a wall of rows.
  const [collapsed, setCollapsed] = useState<Set<ApplicationStatus>>(new Set(APPLICATION_STATUSES))

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setApplications(await getApplications())
    } catch (err) {
      setError(String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  const reloadSettings = useCallback(async () => {
    setSettings(await getAppSettings())
  }, [])

  // `locked` is the shell's own gate: every read needs a session, so asking for
  // the list before sign-in resolves would only ever be refused. In the demo
  // it is false and the same call is answered from the fixtures instead.
  //
  // `demo` is also a dependency, not just `locked`: going straight from the
  // demo into a real sign-in leaves `locked` at false the whole way through
  // (both demo and signed-in-authorized read as unlocked), so a `locked`-only
  // effect never reruns and the sample-data fixtures stay on screen until a
  // manual refresh. `demo` flips true→false on that same transition and
  // forces the reload.
  useEffect(() => {
    if (locked) return
    void reload()
    // Bulk, not per-application: getInterviews() with no id returns every
    // interview, one request instead of one per row for the whole list.
    void getInterviews().then(setInterviews)
    void reloadSettings()
  }, [locked, demo, reload, reloadSettings])

  const getApplication = useCallback(
    (id: string) => applications.find((app) => app.id === id),
    [applications],
  )

  const create = useCallback(async (input: NewApplication) => {
    const app = await addApplication(input)
    setApplications((prev) => [...prev, app])
    return app
  }, [])

  const update = useCallback(async (id: string, patch: ApplicationPatch) => {
    const show = (app: Application) => setApplications((prev) => prev.map((a) => (a.id === id ? app : a)))
    try {
      const app = await updateApplication(id, patch)
      show(app)
      return app
    } catch (error) {
      // Refused because it changed elsewhere, in the sheet say: show it as it
      // stands now, so the change can be looked at again and repeated.
      if (error instanceof OutdatedError && error.latest) show(error.latest as Application)
      throw error
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    await deleteApplication(id)
    setApplications((prev) => prev.filter((a) => a.id !== id))
  }, [])

  const toggleGroup = useCallback((group: ApplicationStatus) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(group)) next.delete(group)
      else next.add(group)
      return next
    })
  }, [])

  const value = useMemo(
    () => ({
      applications,
      loading,
      error,
      reload,
      getApplication,
      create,
      update,
      remove,
      interviews,
      settings,
      reloadSettings,
      query,
      setQuery,
      statusFilter,
      setStatusFilter,
      collapsed,
      toggleGroup,
    }),
    [
      applications,
      loading,
      error,
      reload,
      getApplication,
      create,
      update,
      remove,
      interviews,
      settings,
      reloadSettings,
      query,
      statusFilter,
      collapsed,
      toggleGroup,
    ],
  )

  return <ApplicationsContext value={value}>{children}</ApplicationsContext>
}

export function useApplications(): ApplicationsContextValue {
  const value = useContext(ApplicationsContext)
  if (!value) throw new Error('useApplications must be used inside an ApplicationsProvider')
  return value
}
