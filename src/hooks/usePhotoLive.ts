import type { RealtimeChannel } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type GalleryPhoto, LIVE_CHANNEL, VISIBILITY_EVENT } from '../lib/photosApi'
import { pageLoaded } from '../lib/pageLoaded'
import { withSupabase } from '../lib/supabase'

const POLL_MS = 20_000

type Handlers = {
  /** A new visible photo row (Realtime INSERT). */
  onInsert: (photo: GalleryPhoto) => void
  /** Hint that the admin hid or unhid this photo: re-check it. */
  onVisibility: (id: string) => void
  /** Catch up: after (re)connecting, returning to the tab, or every 20 s while offline. */
  onResync: () => void
}

/**
 * One Realtime channel for photos: INSERTs, plus the admin's hide/unhide
 * broadcast. Returns whether it's live and a function to send that broadcast.
 */
export function usePhotoLive(handlers: Handlers): { live: boolean; notifyVisibility: (id: string) => void } {
  const [live, setLive] = useState(false)
  const ref = useRef(handlers)
  const channelRef = useRef<RealtimeChannel | null>(null)
  useEffect(() => {
    ref.current = handlers
  })

  useEffect(() => {
    return withSupabase((supabase) => {
      const channel = supabase
        .channel(LIVE_CHANNEL, { config: { broadcast: { self: false } } })
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'photos' }, (payload) => {
          ref.current.onInsert(payload.new as GalleryPhoto)
        })
        .on('broadcast', { event: VISIBILITY_EVENT }, ({ payload }) => {
          const id = (payload as { id?: unknown })?.id
          if (typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) ref.current.onVisibility(id)
        })
        .subscribe((status) => {
          const ok = status === 'SUBSCRIBED'
          setLive(ok)
          if (ok) ref.current.onResync()
        })
      channelRef.current = channel
      return () => {
        channelRef.current = null
        setLive(false)
        void supabase.removeChannel(channel)
      }
    }, pageLoaded()) // Realtime can wait until the first photos are on screen
  }, [])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') ref.current.onResync()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = live ? undefined : window.setInterval(() => ref.current.onResync(), POLL_MS)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      if (timer) window.clearInterval(timer)
    }
  }, [live])

  const notifyVisibility = useCallback((id: string) => {
    void channelRef.current?.send({ type: 'broadcast', event: VISIBILITY_EVENT, payload: { id } })
  }, [])

  return { live, notifyVisibility }
}
