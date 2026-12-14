import { useCallback, useEffect, useRef, useState } from 'react'
import { getSupabase } from '../lib/supabase'
import { toApiError } from '../lib/teamsApi'

export type LiveQuery<T> = {
  status: 'loading' | 'ready' | 'error'
  data: T | null
  error: string | null
  live: boolean
  reload: () => Promise<void>
}

const POLL_MS = 20_000
let seq = 0

/**
 * Load some data and reload it whenever a row changes in any of `tables`
 * (Supabase Realtime postgres_changes). Small datasets only: every change
 * triggers a full, debounced refetch, which keeps derived data (standings)
 * exactly in step with the database. Polls while the socket is down.
 * `load` must be stable (a module-level function or useCallback).
 */
export function useLiveQuery<T>(load: () => Promise<T>, tables: string[]): LiveQuery<T> {
  const [state, setState] = useState<Omit<LiveQuery<T>, 'live' | 'reload'>>({ status: 'loading', data: null, error: null })
  const [live, setLive] = useState(false)
  const inFlight = useRef<Promise<void> | null>(null)
  const again = useRef(false)

  const reload = useCallback((): Promise<void> => {
    if (inFlight.current) {
      again.current = true
      return inFlight.current
    }
    const run = async () => {
      do {
        again.current = false
        try {
          const data = await load()
          if (!again.current) setState({ status: 'ready', data, error: null })
        } catch (err) {
          const message = toApiError(err).message
          setState((s) => ({ ...s, status: s.status === 'ready' ? 'ready' : 'error', error: message }))
        }
      } while (again.current)
    }
    inFlight.current = run().finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [load])

  const key = tables.join(',')
  useEffect(() => {
    void reload()
    let supabase
    try {
      supabase = getSupabase()
    } catch {
      return
    }
    let timer: number | undefined
    const soon = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void reload(), 150)
    }
    let channel = supabase.channel(`live-${key}-${++seq}`)
    for (const table of key.split(',')) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe((s) => {
      const ok = s === 'SUBSCRIBED'
      setLive(ok)
      if (ok) soon()
    })
    return () => {
      window.clearTimeout(timer)
      setLive(false)
      void supabase.removeChannel(channel)
    }
  }, [key, reload])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = live ? undefined : window.setInterval(() => void reload(), POLL_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (timer) window.clearInterval(timer)
    }
  }, [live, reload])

  return { ...state, live, reload }
}
