import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { Link } from 'react-router'
import { usePhotoLive } from '../../hooks/usePhotoLive'
import { fetchAllPhotos, fetchPhotosAfter, fetchPhotosById, formatPhotoTime, type GalleryPhoto, photoUrl } from '../../lib/photosApi'
import { Sparkle } from '../Sparkle'
import { ChromeText } from '../ui/ChromeText'

const SLIDE_MS = 7000

type State = {
  byId: Record<string, GalleryPhoto>
  /** Play order (shuffled once), looped. */
  deck: string[]
  pos: number
  /** New arrivals jump the queue. */
  priority: string[]
  current: string | null
  justIn: boolean
  loaded: boolean
}

type Action =
  | { type: 'loaded'; photos: GalleryPhoto[]; deck: string[] }
  | { type: 'arrive'; photos: GalleryPhoto[] }
  | { type: 'remove'; id: string }
  | { type: 'show'; id: string; justIn: boolean; pos: number; fromPriority: boolean }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded':
      return { ...s, byId: Object.fromEntries(a.photos.map((p) => [p.id, p])), deck: a.deck, pos: -1, loaded: true }
    case 'arrive': {
      const fresh = a.photos.filter((p) => !s.byId[p.id])
      if (!fresh.length) return s
      const ids = fresh.map((p) => p.id)
      return {
        ...s,
        byId: { ...s.byId, ...Object.fromEntries(fresh.map((p) => [p.id, p])) },
        // Into the deck right after the current slide, and to the front of the line.
        deck: [...s.deck.slice(0, s.pos + 1), ...ids, ...s.deck.slice(s.pos + 1)],
        priority: [...s.priority, ...ids],
      }
    }
    case 'remove': {
      if (!s.byId[a.id]) return s
      const byId = { ...s.byId }
      delete byId[a.id]
      const idx = s.deck.indexOf(a.id)
      return {
        ...s,
        byId,
        deck: s.deck.filter((id) => id !== a.id),
        pos: idx !== -1 && idx <= s.pos ? s.pos - 1 : s.pos,
        priority: s.priority.filter((id) => id !== a.id),
      }
    }
    case 'show':
      return {
        ...s,
        current: a.id,
        justIn: a.justIn,
        pos: a.pos,
        priority: a.fromPriority ? s.priority.filter((id) => id !== a.id) : s.priority,
      }
  }
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Decode the next image before switching, so the projector never shows a half-loaded photo. */
function preload(src: string): Promise<void> {
  const img = new Image()
  img.src = src
  return Promise.race([img.decode().catch(() => {}), new Promise<void>((r) => setTimeout(r, 8000))])
}

/** Full-screen projector slideshow at /photos?mode=slideshow. */
export function Slideshow() {
  const [s, dispatch] = useReducer(reducer, { byId: {}, deck: [], pos: -1, priority: [], current: null, justIn: false, loaded: false })
  const [paused, setPaused] = useState(false)
  const [chrome, setChrome] = useState(true)
  const [shown, setShown] = useState<string[]>([])
  const stateRef = useRef(s)
  const busy = useRef(false)
  useEffect(() => {
    stateRef.current = s
  })

  const advance = useCallback(async (step: 1 | -1 = 1) => {
    if (busy.current) return
    const st = stateRef.current
    let id: string | undefined
    let pos = st.pos
    let fromPriority = false
    if (step === 1 && st.priority.length) {
      id = st.priority[0]
      fromPriority = true
      pos = Math.max(0, st.deck.indexOf(id))
    } else if (st.deck.length) {
      pos = (((st.pos + step) % st.deck.length) + st.deck.length) % st.deck.length
      id = st.deck[pos]
    }
    if (!id) return
    busy.current = true
    await preload(photoUrl(st.byId[id].path))
    busy.current = false
    if (!stateRef.current.byId[id]) return // hidden while loading
    dispatch({ type: 'show', id, justIn: fromPriority, pos, fromPriority })
    setShown((prev) => [...prev.filter((x) => x !== id).slice(-1), id])
  }, [])

  const load = useCallback(async function loadAll(): Promise<void> {
    try {
      const photos = await fetchAllPhotos()
      dispatch({ type: 'loaded', photos, deck: shuffle(photos.map((p) => p.id)) })
    } catch {
      window.setTimeout(() => void loadAll(), 5000)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  // First slide, then one every SLIDE_MS (a new arrival waits at most one slide).
  const { loaded, current: currentId, byId } = s
  const waiting = s.deck.length + s.priority.length
  useEffect(() => {
    if (loaded && !currentId && waiting) void advance()
  }, [loaded, currentId, waiting, advance])
  useEffect(() => {
    if (paused) return
    const t = window.setInterval(() => void advance(), SLIDE_MS)
    return () => window.clearInterval(t)
  }, [paused, advance])

  // The current photo was hidden by the admin: move on right away.
  useEffect(() => {
    if (currentId && !byId[currentId]) void advance()
  }, [currentId, byId, advance])

  usePhotoLive({
    onInsert: (p) => {
      if (p?.id && !(p as { hidden?: boolean }).hidden) dispatch({ type: 'arrive', photos: [p] })
    },
    onVisibility: (id) => {
      fetchPhotosById([id]).then((rows) => dispatch(rows.length ? { type: 'arrive', photos: rows } : { type: 'remove', id }), () => {})
    },
    onResync: () => {
      const st = stateRef.current
      if (!st.loaded) return
      const newest = Object.values(st.byId).reduce<string | null>((m, p) => (m && m > p.created_at ? m : p.created_at), null)
      if (!newest) return void load()
      fetchPhotosAfter(newest).then((photos) => photos.length && dispatch({ type: 'arrive', photos }), () => {})
    },
  })

  // Keys, and hide the cursor + controls when the mouse rests.
  useEffect(() => {
    let t = window.setTimeout(() => setChrome(false), 3000)
    const wake = () => {
      setChrome(true)
      window.clearTimeout(t)
      t = window.setTimeout(() => setChrome(false), 3000)
    }
    const onKey = (e: KeyboardEvent) => {
      wake()
      if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      } else if (e.key === 'ArrowRight') void advance(1)
      else if (e.key === 'ArrowLeft') void advance(-1)
      else if (e.key.toLowerCase() === 'f') toggleFullscreen()
    }
    window.addEventListener('pointermove', wake)
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', onKey)
    }
  }, [advance])

  const current = s.current ? s.byId[s.current] : null
  const total = Object.keys(s.byId).length

  return (
    <div className={`fixed inset-0 z-[60] overflow-hidden bg-[#050d2e] text-white ${chrome ? '' : 'cursor-none'}`} aria-label="Photo slideshow" role="region">
      {shown.map((id) => {
        const p = s.byId[id]
        if (!p) return null
        const top = id === s.current
        return (
          <div key={id} className={`absolute inset-0 transition-opacity duration-1000 ${top ? 'z-10 opacity-100' : 'z-0 opacity-0'}`}>
            <img src={photoUrl(p.thumb_path)} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl" />
            <img src={photoUrl(p.path)} alt={`Photo by ${p.uploader_name ?? 'a guest'}`} className={`absolute inset-0 h-full w-full object-contain ${top ? 'ken-burns' : ''}`} />
          </div>
        )
      })}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between bg-gradient-to-b from-[#050d2e]/80 to-transparent px-8 pt-6 pb-16">
        <ChromeText className="text-3xl lg:text-4xl">Photo Dump</ChromeText>
        <p className="label text-silver">Sprig Xmas '26 · {total} photo{total === 1 ? '' : 's'}</p>
      </div>

      {current && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-6 bg-gradient-to-t from-[#050d2e]/85 to-transparent px-8 pt-20 pb-7">
          <div>
            {s.justIn && (
              <p className="label mb-2 inline-flex items-center gap-2 rounded-full bg-electric px-3 py-1 text-white">
                <Sparkle size={14} color="white" twinkle={false} /> Just in
              </p>
            )}
            <p className="text-2xl font-extrabold lg:text-3xl">📷 {current.uploader_name ?? 'A guest'}</p>
            <p className="label mt-1 text-silver">{formatPhotoTime(current.created_at)}</p>
          </div>
          <p className="max-w-xs text-right text-lg font-bold text-silver">
            Add yours: <span className="text-white">{window.location.host}/photos</span>
          </p>
        </div>
      )}

      {s.loaded && !total && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 text-center">
          <ChromeText className="text-6xl">Photo Dump</ChromeText>
          <p className="text-2xl font-bold">No photos yet. Be the first!</p>
          <p className="text-xl text-silver">{window.location.host}/photos</p>
        </div>
      )}
      {!s.loaded && <p className="label absolute inset-0 z-20 flex items-center justify-center text-silver">Loading photos…</p>}

      <div className={`absolute top-20 right-6 z-30 flex gap-2 transition-opacity duration-300 ${chrome ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
        <button type="button" onClick={() => void advance(-1)} className="rounded-full bg-white/15 px-4 py-2 font-bold hover:bg-white/30" aria-label="Previous photo">‹</button>
        <button type="button" onClick={() => setPaused((p) => !p)} className="rounded-full bg-white/15 px-4 py-2 font-bold hover:bg-white/30">
          {paused ? 'Play' : 'Pause'}
        </button>
        <button type="button" onClick={() => void advance(1)} className="rounded-full bg-white/15 px-4 py-2 font-bold hover:bg-white/30" aria-label="Next photo">›</button>
        <button type="button" onClick={toggleFullscreen} className="rounded-full bg-white/15 px-4 py-2 font-bold hover:bg-white/30">Full screen</button>
        <Link to="/photos" className="rounded-full bg-white px-4 py-2 font-bold text-navy">Exit</Link>
      </div>
    </div>
  )
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}
