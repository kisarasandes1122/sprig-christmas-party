import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Attendee, Team } from '../lib/database.types'
import { withSupabase } from '../lib/supabase'
import { fetchAttendees, fetchTeams, toApiError } from '../lib/teamsApi'

export type TeamsLive = {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  teams: Team[]
  attendees: Attendee[]
  /** True while the Realtime channel is subscribed. Otherwise we poll. */
  live: boolean
  reload: () => Promise<void>
  /** Apply a row we just changed ourselves, without waiting for Realtime. */
  upsertLocal: (a: Attendee) => void
  removeLocal: (id: string) => void
}

const POLL_MS = 20_000
let channelSeq = 0

function upsert(list: Attendee[], row: Attendee): Attendee[] {
  const i = list.findIndex((a) => a.id === row.id)
  if (i === -1) return [...list, row]
  const next = [...list]
  next[i] = row
  return next
}

/**
 * Teams + attendees, kept current with Supabase Realtime (postgres_changes on
 * public.attendees). Falls back to polling while the socket is down, and
 * refetches on reconnect / when the tab becomes visible, so nothing is missed.
 */
export function useTeamsLive(): TeamsLive {
  const [data, setData] = useState<Pick<TeamsLive, 'status' | 'error' | 'teams' | 'attendees'>>({
    status: 'loading',
    error: null,
    teams: [],
    attendees: [],
  })
  const [live, setLive] = useState(false)
  const inFlight = useRef<Promise<void> | null>(null)
  const dirty = useRef(false)

  const reload = useCallback((): Promise<void> => {
    if (inFlight.current) {
      dirty.current = true
      return inFlight.current
    }
    const run = async () => {
      do {
        dirty.current = false
        try {
          const [teams, attendees] = await Promise.all([fetchTeams(), fetchAttendees()])
          // A change arrived while we were fetching: our snapshot may be stale.
          if (dirty.current) continue
          setData({ status: 'ready', error: null, teams, attendees })
        } catch (err) {
          const message = toApiError(err).message
          // Keep showing the last good data if we have it.
          setData((d) => ({ ...d, status: d.status === 'ready' ? 'ready' : 'error', error: message }))
        }
      } while (dirty.current)
    }
    inFlight.current = run().finally(() => {
      inFlight.current = null
    })
    return inFlight.current
  }, [])

  const upsertLocal = useCallback((a: Attendee) => setData((d) => ({ ...d, attendees: upsert(d.attendees, a) })), [])
  const removeLocal = useCallback(
    (id: string) => setData((d) => ({ ...d, attendees: d.attendees.filter((a) => a.id !== id) })),
    [],
  )

  // Realtime subscription.
  useEffect(() => {
    void reload()
    // Missing env: reload() already surfaced the error, and withSupabase does nothing.
    return withSupabase((supabase) => {
      const channel = supabase
        .channel(`attendees-live-${++channelSeq}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'attendees' }, (p: RealtimePostgresChangesPayload<Attendee>) => {
          if (inFlight.current) dirty.current = true
          if (p.eventType === 'DELETE') {
            const id = (p.old as Partial<Attendee>).id
            if (id) removeLocal(id)
          } else {
            upsertLocal(p.new)
          }
        })
        // Team renamed in Admin: refetch (rare, tiny).
        .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, () => void reload())
        .subscribe((state) => {
          const ok = state === 'SUBSCRIBED'
          setLive(ok)
          // (Re)joined: catch up on anything that happened while disconnected.
          if (ok) void reload()
        })
      return () => {
        setLive(false)
        void supabase.removeChannel(channel)
      }
    })
  }, [reload, upsertLocal, removeLocal])

  // Poll while Realtime is down; refetch when the tab comes back.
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

  return { ...data, live, reload, upsertLocal, removeLocal }
}
