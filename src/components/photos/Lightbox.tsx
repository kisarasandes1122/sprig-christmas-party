import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { downloadPhoto, formatPhotoTime, type GalleryPhoto, photoUrl } from '../../lib/photosApi'

type Props = {
  photos: GalleryPhoto[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
  /** Called when the viewer gets near the last loaded photo. */
  onNearEnd?: () => void
}

const MAX_ZOOM = 4

/** Full-screen viewer: swipe / arrow keys, pinch + wheel + double-tap zoom, download. */
export function Lightbox({ photos, index, onIndex, onClose, onNearEnd }: Props) {
  const photo = photos[index]
  const closeRef = useRef<HTMLButtonElement>(null)
  const [downloading, setDownloading] = useState<'idle' | 'busy' | 'error'>('idle')
  const go = (delta: number) => {
    const next = index + delta
    if (next >= 0 && next < photos.length) onIndex(next)
  }
  const goRef = useRef(go)
  const closeFn = useRef(onClose)
  useEffect(() => {
    goRef.current = go
    closeFn.current = onClose
  })

  // Focus, keyboard, and no page scrolling underneath.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeFn.current()
      else if (e.key === 'ArrowRight') goRef.current(1)
      else if (e.key === 'ArrowLeft') goRef.current(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [])

  // Warm the neighbours; ask for more photos near the end.
  useEffect(() => {
    for (const i of [index + 1, index - 1]) {
      const p = photos[i]
      if (p) new Image().src = photoUrl(p.path)
    }
    if (index >= photos.length - 3) onNearEnd?.()
  }, [index, photos, onNearEnd])

  if (!photo) return null

  const save = async () => {
    setDownloading('busy')
    try {
      await downloadPhoto(photo)
      setDownloading('idle')
    } catch {
      setDownloading('error')
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-[70] flex flex-col bg-[#050d2e] text-white">
      <div className="flex items-center gap-3 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 sm:px-5">
        <p className="label text-silver tabular-nums" aria-live="polite">
          {index + 1} / {photos.length}
        </p>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">
          📷 {photo.uploader_name ?? 'A guest'} · {formatPhotoTime(photo.created_at)}
        </p>
        <button type="button" onClick={save} disabled={downloading === 'busy'} className="rounded-full border-2 border-white px-3 py-2 text-xs font-extrabold tracking-wider uppercase hover:bg-white hover:text-navy disabled:opacity-60">
          {downloading === 'busy' ? 'Saving…' : downloading === 'error' ? 'Retry save' : 'Download'}
        </button>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-white text-xl leading-none hover:bg-white hover:text-navy">
          ×
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <Stage key={photo.id} photo={photo} onSwipe={(dir) => go(dir)} onClose={onClose} />
        {index > 0 && (
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute top-1/2 left-2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl hover:bg-white/30 sm:flex">
            ‹
          </button>
        )}
        {index < photos.length - 1 && (
          <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute top-1/2 right-2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-2xl hover:bg-white/30 sm:flex">
            ›
          </button>
        )}
      </div>
      <p className="px-4 pt-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-xs text-silver/80">
        Swipe for more · pinch or double-tap to zoom · swipe down to close
      </p>
    </div>
  )
}

type View = { s: number; x: number; y: number }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** One photo with its own zoom/pan state (re-keyed per photo, so it resets). */
function Stage({ photo, onSwipe, onClose }: { photo: GalleryPhoto; onSwipe: (dir: 1 | -1) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 })
  const [drag, setDrag] = useState({ dx: 0, dy: 0 })
  const [loaded, setLoaded] = useState<'loading' | 'ok' | 'error'>('loading')
  const [gesturing, setGesturing] = useState(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef({ startDist: 0, startS: 1, startX: 0, startY: 0, startTx: 0, startTy: 0, t0: 0, lastTap: 0, moved: false })

  const bound = (v: View): View => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || v.s <= 1) return { s: Math.max(1, v.s), x: 0, y: 0 }
    const mx = ((v.s - 1) * r.width) / 2
    const my = ((v.s - 1) * r.height) / 2
    return { s: v.s, x: clamp(v.x, -mx, mx), y: clamp(v.y, -my, my) }
  }

  const zoomAt = (s: number, clientX: number, clientY: number) => {
    const r = ref.current!.getBoundingClientRect()
    const px = clientX - (r.left + r.width / 2)
    const py = clientY - (r.top + r.height / 2)
    setView((v) => {
      const k = s / v.s
      return bound({ s, x: px - (px - v.x) * k, y: py - (py - v.y) * k })
    })
  }

  const dist = () => {
    const [a, b] = [...pointers.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  const onDown = (e: ReactPointerEvent) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* pointer already gone */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    setGesturing(true)
    const st = g.current
    if (pointers.current.size === 2) {
      st.startDist = dist()
      st.startS = view.s
      setDrag({ dx: 0, dy: 0 })
    } else if (pointers.current.size === 1) {
      Object.assign(st, { startX: e.clientX, startY: e.clientY, startTx: view.x, startTy: view.y, t0: performance.now(), moved: false })
    }
  }

  const onMove = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const st = g.current
    if (pointers.current.size === 2 && st.startDist > 0) {
      const [a, b] = [...pointers.current.values()]
      zoomAt(clamp((st.startS * dist()) / st.startDist, 1, MAX_ZOOM), (a.x + b.x) / 2, (a.y + b.y) / 2)
      st.moved = true
      return
    }
    const dx = e.clientX - st.startX
    const dy = e.clientY - st.startY
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) st.moved = true
    if (view.s > 1) setView(bound({ s: view.s, x: st.startTx + dx, y: st.startTy + dy }))
    else setDrag({ dx, dy: Math.max(0, dy) })
  }

  const onUp = (e: ReactPointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return
    const st = g.current
    if (pointers.current.size === 1) {
      // Finished a pinch with one finger still down: continue as a pan from here.
      const [p] = [...pointers.current.values()]
      Object.assign(st, { startX: p.x, startY: p.y, startTx: view.x, startTy: view.y })
      return
    }
    if (pointers.current.size > 0) return
    setGesturing(false)
    const { dx, dy } = drag
    setDrag({ dx: 0, dy: 0 })
    if (view.s <= 1 && st.moved) {
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1)
      else if (dy > 110) onClose()
      return
    }
    if (!st.moved && performance.now() - st.t0 < 300) {
      const now = performance.now()
      if (now - st.lastTap < 320) {
        st.lastTap = 0
        if (view.s > 1) setView({ s: 1, x: 0, y: 0 })
        else zoomAt(2.5, e.clientX, e.clientY)
      } else st.lastTap = now
    }
  }

  const onWheel = (e: ReactWheelEvent) => {
    zoomAt(clamp(view.s * Math.exp(-e.deltaY * 0.0025), 1, MAX_ZOOM), e.clientX, e.clientY)
  }

  const swiping = view.s <= 1 && (drag.dx !== 0 || drag.dy !== 0)
  const transform = swiping
    ? `translate(${drag.dx}px, ${drag.dy}px) scale(${1 - Math.min(drag.dy, 300) / 1500})`
    : `translate(${view.x}px, ${view.y}px) scale(${view.s})`

  return (
    <div
      ref={ref}
      className="absolute inset-0 touch-none overflow-hidden select-none"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onWheel={onWheel}
      style={{ cursor: view.s > 1 ? 'grab' : 'zoom-in' }}
    >
      <div
        className={`absolute inset-2 sm:inset-6 ${gesturing ? '' : 'transition-transform duration-200 ease-out'}`}
        style={{ transform, opacity: swiping ? 1 - Math.min(drag.dy, 300) / 600 : 1 }}
      >
        <img src={photoUrl(photo.thumb_path)} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full object-contain blur-[2px]" />
        <img
          src={photoUrl(photo.path)}
          alt={`Photo by ${photo.uploader_name ?? 'a guest'}`}
          draggable={false}
          onLoad={() => setLoaded('ok')}
          onError={() => setLoaded('error')}
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${loaded === 'ok' ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      {loaded !== 'ok' && (
        <p className="label absolute bottom-3 left-1/2 -translate-x-1/2 text-silver" aria-live="polite">
          {loaded === 'error' ? "Couldn't load this photo" : 'Loading full size…'}
        </p>
      )}
    </div>
  )
}
