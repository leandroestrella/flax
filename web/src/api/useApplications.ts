/**
 * Loads and mutates the applications list, shared by the list view and the
 * create/edit dialog so both stay in sync without a refetch round-trip.
 */
import { useCallback, useEffect, useState } from 'react'
import { addApplication, deleteApplication, getApplications, updateApplication } from './client'
import type { Application, ApplicationPatch, NewApplication } from './types'

export function useApplications() {
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
    void reload()
  }, [reload])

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

  return { applications, loading, error, reload, create, update, remove }
}
