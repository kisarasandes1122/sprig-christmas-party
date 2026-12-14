import { useCallback, useEffect, useReducer, useRef } from 'react'
import { emptyLayout, type Layout, place, type Placeable, relayout, remove } from '../lib/masonry'
import {
  aspectOf,
  fetchPhotoCount,
  fetchPhotoPage,
  fetchPhotosAfter,
  fetchPhotosById,
  type GalleryPhoto,
  PAGE_SIZE,
} from '../lib/photosApi'
import { toApiError } from '../lib/teamsApi'
import { usePhotoLive } from './usePhotoLive'

type State = {
  status: 'loading' | 'ready' | 'error'
  error: string | null
  byId: Record<string, GalleryPhoto>
  /** Newest first. */
  order: string[]
  layout: Layout
  /** Arrivals held back while the viewer is scrolled down. */
  pending: GalleryPhoto[]
  /** Ids that just arrived live (sparkle-in). */
  fresh: Record<string, true>
  hasMore: boolean
  loadingMore: boolean
  count: number | null
}

type Action =
  | { type: 'first'; page: GalleryPhoto[] }
  | { type: 'more'; page: GalleryPhoto[] }
  | { type: 'loadingMore' }
  | { type: 'arrive'; photos: GalleryPhoto[]; buffer: boolean }
  | { type: 'flush' }
  | { type: 'remove'; id: string }
  | { type: 'cols'; cols: number }
  | { type: 'count'; count: number }
  | { type: 'error'; error: string }

const toPlaceable = (p: GalleryPhoto): Placeable => ({ id: p.id, aspect: aspectOf(p) })
const newestFirst = (a: GalleryPhoto, b: GalleryPhoto) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1)

function withPhotos(s: State, photos: GalleryPhoto[]) {
  const byId = { ...s.byId }
  for (const p of photos) byId[p.id] = p
  const order = Object.values(byId).sort(newestFirst).map((p) => p.id)
  return { byId, order }
}

function addOnTop(s: State, photos: GalleryPhoto[], markFresh: boolean): State {
  const fresh = photos.filter((p) => !s.byId[p.id]).sort(newestFirst)
  if (!fresh.length) return s
  return {
    ...s,
    ...withPhotos(s, fresh),
    layout: place(s.layout, fresh.map(toPlaceable), 'top'),
    fresh: markFresh ? { ...s.fresh, ...Object.fromEntries(fresh.map((p) => [p.id, true as const])) } : s.fresh,
  }
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'first': {
      // First load, or a catch-up while the gallery is already showing photos.
      if (s.order.length) return addOnTop(s, a.page, false)
      return {
        ...s,
        status: 'ready',
        error: null,
        ...withPhotos(s, a.page),
        layout: place(s.layout, a.page.map(toPlaceable), 'bottom'),
        hasMore: a.page.length === PAGE_SIZE,
      }
    }
    case 'loadingMore':
      return { ...s, loadingMore: true }
    case 'more': {
      const page = a.page.filter((p) => !s.byId[p.id])
      return {
        ...s,
        ...withPhotos(s, page),
        layout: place(s.layout, page.map(toPlaceable), 'bottom'),
        hasMore: a.page.length === PAGE_SIZE,
        loadingMore: false,
      }
    }
    case 'arrive': {
      const photos = a.photos.filter((p) => !s.byId[p.id] && !s.pending.some((q) => q.id === p.id))
      if (!photos.length) return s
      if (a.buffer) return { ...s, pending: [...photos, ...s.pending] }
      return addOnTop(s, photos, true)
    }
    case 'flush':
      return addOnTop({ ...s, pending: [] }, s.pending, true)
    case 'remove': {
      const p = s.byId[a.id]
      const pending = s.pending.filter((q) => q.id !== a.id)
      if (!p) return pending.length === s.pending.length ? s : { ...s, pending }
      const byId = { ...s.byId }
      delete byId[a.id]
      return { ...s, byId, pending, order: s.order.filter((id) => id !== a.id), layout: remove(s.layout, a.id, aspectOf(p)) }
    }
    case 'cols':
      if (a.cols === s.layout.cols) return s
      return { ...s, layout: relayout(a.cols, s.order.map((id) => toPlaceable(s.byId[id]))) }
    case 'count':
      return { ...s, count: a.count }
    case 'error':
      return { ...s, status: s.status === 'ready' ? 'ready' : 'error', error: a.error, loadingMore: false }
  }
}

const initial = (cols: number): State => ({
  status: 'loading',
  error: null,
  byId: {},
  order: [],
  layout: emptyLayout(cols),
  pending: [],
  fresh: {},
  hasMore: false,
  loadingMore: false,
  count: null,
})

/**
 * The gallery's data: newest first, pages of 40, live arrivals (held back
 * behind a "new photos" pill while `shouldBuffer()` says the viewer is
 * scrolled down), and hide/unhide hints from the admin.
 */
export function usePhotoFeed(initialCols: number, shouldBuffer: () => boolean) {
  const [state, dispatch] = useReducer(reducer, initialCols, initial)
  const stateRef = useRef(state)
  const bufferRef = useRef(shouldBuffer)
  useEffect(() => {
    stateRef.current = state
    bufferRef.current = shouldBuffer
  })

  const refreshCount = useCallback(() => {
    fetchPhotoCount().then((count) => dispatch({ type: 'count', count }), () => {})
  }, [])

  const loadFirst = useCallback(async () => {
    try {
      const page = await fetchPhotoPage()
      dispatch({ type: 'first', page })
    } catch (err) {
      dispatch({ type: 'error', error: toApiError(err).message })
    }
    refreshCount()
  }, [refreshCount])

  useEffect(() => {
    void loadFirst()
  }, [loadFirst])

  const loadMore = useCallback(async () => {
    const s = stateRef.current
    if (!s.hasMore || s.loadingMore || s.status !== 'ready') return
    dispatch({ type: 'loadingMore' })
    try {
      const last = s.byId[s.order[s.order.length - 1]]
      dispatch({ type: 'more', page: await fetchPhotoPage(last?.created_at) })
    } catch (err) {
      dispatch({ type: 'error', error: toApiError(err).message })
    }
  }, [])

  /** New photos since the newest we have (or a first load if we have none). */
  const catchUp = useCallback(async () => {
    const s = stateRef.current
    const newest = s.pending[0] ?? s.byId[s.order[0]]
    if (!newest) return loadFirst()
    try {
      const photos = await fetchPhotosAfter(newest.created_at)
      if (photos.length) dispatch({ type: 'arrive', photos, buffer: bufferRef.current() })
    } catch {
      /* next resync will try again */
    }
    refreshCount()
  }, [loadFirst, refreshCount])

  const { live } = usePhotoLive({
    onInsert: (photo) => {
      if (!photo?.id || (photo as { hidden?: boolean }).hidden) return
      dispatch({ type: 'arrive', photos: [photo], buffer: bufferRef.current() })
      refreshCount()
    },
    onVisibility: (id) => {
      fetchPhotosById([id]).then((rows) => {
        if (rows.length) dispatch({ type: 'arrive', photos: rows, buffer: bufferRef.current() })
        else dispatch({ type: 'remove', id })
        refreshCount()
      }, () => {})
    },
    onResync: () => void catchUp(),
  })

  const setCols = useCallback((cols: number) => dispatch({ type: 'cols', cols }), [])
  const flush = useCallback(() => dispatch({ type: 'flush' }), [])
  const photos = state.order.map((id) => state.byId[id])

  return { ...state, photos, live, loadMore, catchUp, setCols, flush, retry: loadFirst }
}
