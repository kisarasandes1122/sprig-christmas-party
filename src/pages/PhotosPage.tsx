import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '../components/PageHeader'
import { Gallery } from '../components/photos/Gallery'
import { Lightbox } from '../components/photos/Lightbox'
import { PhotoUploader } from '../components/photos/PhotoUploader'
import { Slideshow } from '../components/photos/Slideshow'
import { ButtonLink } from '../components/ui/Button'
import { Toast } from '../components/ui/Toast'
import { usePhotoFeed } from '../hooks/usePhotoFeed'
import { columnsFor } from '../lib/masonry'
import { PHOTO_GOAL } from '../lib/photosApi'

export default function PhotosPage() {
  const [params] = useSearchParams()
  return params.get('mode') === 'slideshow' ? <Slideshow /> : <PhotoWall />
}

function PhotoWall() {
  const galleryRef = useRef<HTMLDivElement>(null)
  /** Hold live arrivals back while the viewer is looking further down the wall. */
  const scrolledDown = useCallback(() => {
    const el = galleryRef.current
    return !!el && el.getBoundingClientRect().top < -240
  }, [])
  const feed = usePhotoFeed(columnsFor(Math.min(window.innerWidth, 1024) - 40), scrolledDown)
  const { setCols, loadMore, flush, catchUp } = feed
  const [openId, setOpenId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null)
  const showToast = useCallback((text: string) => setToast({ key: Date.now(), text }), [])
  const hideToast = useCallback(() => setToast(null), [])
  const onPhotoAdded = useCallback(() => void catchUp(), [catchUp])

  // Columns follow the gallery's width.
  useEffect(() => {
    const el = galleryRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setCols(columnsFor(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [setCols])

  // Infinite scroll (there's also a button, for keyboards and screen readers).
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void loadMore(), { rootMargin: '1200px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore, feed.status])

  // Back near the top: show held-back arrivals.
  const pendingCount = feed.pending.length
  useEffect(() => {
    if (!pendingCount) return
    const onScroll = () => {
      if (!scrolledDown()) flush()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [pendingCount, flush, scrolledDown])

  const showNew = () => {
    flush()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    galleryRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }

  // -1 also when the open photo gets hidden: the viewer just closes.
  const openIndex = openId ? feed.order.indexOf(openId) : -1

  const count = feed.count ?? feed.order.length
  const pct = Math.min(100, (count / PHOTO_GOAL) * 100)

  return (
    <>
      <PageHeader eyebrow="Strike a pose" title="Photo Dump">
        Snap it, share it, see it on the big screen. Every photo lands here live.
      </PageHeader>

      <div className="mx-auto max-w-6xl px-3 pb-40 sm:px-5">
        <section className="card mx-auto mb-6 max-w-2xl p-5" aria-label="Photo count">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <p>
              <span className="font-display text-4xl font-black italic tabular-nums" aria-live="polite">{count}</span>{' '}
              <span className="font-bold">photo{count === 1 ? '' : 's'} in the dump</span>
            </p>
            <p className="label text-electric-ink">Aim: {PHOTO_GOAL} photos</p>
          </div>
          <div className="mt-3 h-3 overflow-hidden rounded-full border-2 border-navy bg-cream" role="progressbar" aria-label={`Progress to ${PHOTO_GOAL} photos`} aria-valuemin={0} aria-valuemax={PHOTO_GOAL} aria-valuenow={count}>
            <div className="h-full bg-electric transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="label flex items-center gap-2 text-navy/80">
              <span className={`inline-block h-2 w-2 rounded-full ${feed.live ? 'bg-[#1aa35a]' : 'bg-silver'}`} aria-hidden="true" />
              {feed.live ? 'Live' : 'Updating every 20 s'}
            </span>
            <ButtonLink to="/photos?mode=slideshow" variant="secondary" className="py-2 text-xs">
              ▶ Slideshow for the projector
            </ButtonLink>
          </div>
        </section>

        {pendingCount > 0 && (
          <button
            type="button"
            onClick={showNew}
            className="fixed top-[calc(4.25rem+env(safe-area-inset-top))] left-1/2 z-30 -translate-x-1/2 rounded-full border-2 border-navy bg-electric px-5 py-2 text-sm font-extrabold text-white shadow-[3px_3px_0_0_var(--color-navy)]"
          >
            ✨ {pendingCount} new photo{pendingCount === 1 ? '' : 's'}
          </button>
        )}

        <div ref={galleryRef} className="scroll-mt-20">
          {feed.status === 'loading' && <SkeletonWall />}
          {feed.status === 'error' && (
            <div className="card mx-auto max-w-md text-center" role="alert">
              <p className="font-bold">Couldn't load the photos.</p>
              <p className="mt-2 text-sm text-navy/75">{feed.error}</p>
              <button type="button" onClick={() => void feed.retry()} className="btn-primary mt-4">Try again</button>
            </div>
          )}
          {feed.status === 'ready' && feed.order.length === 0 && (
            <div className="card mx-auto max-w-md text-center">
              <p className="text-4xl" aria-hidden="true">🪩</p>
              <p className="mt-3 font-display text-2xl font-black italic">No photos yet</p>
              <p className="mt-2 text-navy/80">Be the first to add one. Tap “Add photos”.</p>
            </div>
          )}
          {feed.status === 'ready' && feed.order.length > 0 && (
            <Gallery layout={feed.layout} byId={feed.byId} fresh={feed.fresh} onOpen={setOpenId} />
          )}
        </div>

        <div ref={sentinel} aria-hidden="true" />
        {feed.status === 'ready' && feed.order.length > 0 && (
          <div className="mt-8 text-center">
            {feed.hasMore ? (
              <button type="button" onClick={() => void loadMore()} disabled={feed.loadingMore} className="btn-secondary">
                {feed.loadingMore ? 'Loading…' : 'Load more photos'}
              </button>
            ) : (
              <p className="label text-navy/80">That’s every photo so far ✦</p>
            )}
          </div>
        )}
      </div>

      <PhotoUploader onPhotoAdded={onPhotoAdded} onToast={showToast} />
      {toast && <Toast key={toast.key} message={toast.text} onDone={hideToast} />}

      {openIndex !== -1 && (
        <Lightbox
          photos={feed.photos}
          index={openIndex}
          onIndex={(i) => setOpenId(feed.order[i])}
          onClose={() => setOpenId(null)}
          onNearEnd={loadMore}
        />
      )}
    </>
  )
}

/** Placeholder tiles with fixed shapes while the first page loads. */
function SkeletonWall() {
  const shapes = [1.33, 0.75, 1, 0.75, 1.33, 0.75, 1, 1.33]
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4" aria-label="Loading photos" role="status">
      {shapes.map((r, i) => (
        <div key={i} className="photo-skeleton rounded-xl border-2 border-navy/20" style={{ aspectRatio: r }} />
      ))}
    </div>
  )
}
