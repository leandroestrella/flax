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
import { addApplication, deleteApplication, getApplications, updateApplication } from './client'
import { APPLICATION_STATUSES, type Application, type ApplicationPatch, type ApplicationStatus, type NewApplication } from './types'
import { useAuth } from '@/auth/AuthProvider'
import { hasBackend } from '@/config'

interface ApplicationsContextValue {
  applications: Application[]
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  getApplication: (id: string) => Application | undefined
  create: (input: NewApplication) => Promise<Application>
  update: (id: string, patch: ApplicationPatch) => Promise<Application>
  remove: (id: string) => Promise<void>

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
  const { status, isAuthorized, configured } = useAuth()
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | 'all'>('all')
  // Every group starts collapsed: the page opens as a per-status summary and
  // you expand the one you came for, rather than scrolling a wall of rows.
  const [collapsed, setCollapsed] = useState<Set<ApplicationStatus>>(new Set(APPLICATION_STATUSES))

  // Same condition the app shell locks on: reads carry an ID token, so asking
  // for the list before sign-in resolves would only ever get a 401.
  const locked = hasBackend && configured && (status !== 'signed-in' || !isAuthorized)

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

  useEffect(() => {
    if (locked) return
    void reload()
  }, [locked, reload])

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
    const app = await updateApplication(id, patch)
    setApplications((prev) => prev.map((a) => (a.id === id ? app : a)))
    return app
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
      query,
      setQuery,
      statusFilter,
      setStatusFilter,
      collapsed,
      toggleGroup,
    }),
    [applications, loading, error, reload, getApplication, create, update, remove, query, statusFilter, collapsed, toggleGroup],
  )

  return <ApplicationsContext value={value}>{children}</ApplicationsContext>
}

export function useApplications(): ApplicationsContextValue {
  const value = useContext(ApplicationsContext)
  if (!value) throw new Error('useApplications must be used inside an ApplicationsProvider')
  return value
}
