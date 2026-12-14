import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { usePhotoLive } from '../../hooks/usePhotoLive'
import type { Photo, StorageUsage } from '../../lib/database.types'
import { buildPhotoZip, type ZipProgress } from '../../lib/photoZip'
import {
  adminListPhotos,
  adminStorageUsage,
  formatBytes,
  formatPhotoTime,
  PHOTO_GOAL,
  photoUrl,
  saveBlob,
  setPhotoHidden,
  STORAGE_LIMIT_BYTES,
} from '../../lib/photosApi'
import { toApiError } from '../../lib/teamsApi'

type Props = { pin: string; lock: () => void }
type Filter = 'all' | 'visible' | 'hidden'
const RENDER_STEP = 60

export function AdminPhotos({ pin, lock }: Props) {
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [shown, setShown] = useState(RENDER_STEP)

  const fail = useCallback((err: unknown) => {
    const e = toApiError(err)
    if (e.kind === 'bad_pin') lock()
    setNotice({ tone: 'error', text: e.message })
  }, [lock])

  const load = useCallback(async () => {
    try {
      const [list, u] = await Promise.all([adminListPhotos(pin), adminStorageUsage(pin)])
      setPhotos(list)
      setUsage(u)
    } catch (err) {
      fail(err)
    }
  }, [pin, fail])

  useEffect(() => {
    let live = true
    Promise.all([adminListPhotos(pin), adminStorageUsage(pin)]).then(([list, u]) => {
      if (!live) return
      setPhotos(list)
      setUsage(u)
    }, fail)
    return () => {
      live = false
    }
  }, [pin, fail])

  // New uploads refresh the list (debounced: a guest may add 30 at once).
  const timer = useRef<number | undefined>(undefined)
  const soon = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void load(), 1500)
  }, [load])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const { notifyVisibility } = usePhotoLive({ onInsert: soon, onVisibility: soon, onResync: soon })

  async function toggle(p: Photo) {
    setBusyId(p.id)
    setNotice(null)
    try {
      const row = await setPhotoHidden(pin, p.id, !p.hidden)
      setPhotos((list) => list?.map((x) => (x.id === row.id ? row : x)) ?? null)
      notifyVisibility(row.id) // open galleries / the slideshow re-check this photo
      setNotice({ tone: 'ok', text: row.hidden ? 'Hidden. It disappears from the wall and slideshow.' : 'Visible again.' })
    } catch (err) {
      fail(err)
    } finally {
      setBusyId(null)
    }
  }

  const counts = useMemo(() => {
    const hidden = photos?.filter((p) => p.hidden).length ?? 0
    return { all: photos?.length ?? 0, hidden, visible: (photos?.length ?? 0) - hidden }
  }, [photos])
  const list = useMemo(() => (photos ?? []).filter((p) => (filter === 'all' ? true : filter === 'hidden' ? p.hidden : !p.hidden)), [photos, filter])

  return (
    <div className="space-y-6">
      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border-2 bg-white px-4 py-3 font-semibold ${notice.tone === 'error' ? 'border-[#B01560] text-[#8A0F4B]' : 'border-[#0E9F9A] text-navy'}`}
        >
          {notice.text}
        </p>
      )}

      <StorageCard usage={usage} photoCount={counts.all} onRefresh={() => void load()} />
      <DownloadCard photos={photos ?? []} />

      <section className="card" aria-labelledby="photos-moderate">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="photos-moderate" className="font-display text-2xl font-black italic">Photos</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter photos">
            {(['all', 'visible', 'hidden'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => {
                  setFilter(f)
                  setShown(RENDER_STEP)
                }}
                className={`rounded-full border-2 border-navy px-3 py-1 text-xs font-extrabold capitalize ${filter === f ? 'bg-navy text-white' : 'bg-white'}`}
              >
                {f} ({counts[f]})
              </button>
            ))}
          </div>
        </div>
        <p className="mt-2 text-sm text-navy/75">Hiding is instant and reversible. Hidden photos stay in storage but nobody else can see them.</p>

        {photos === null ? (
          <p className="label mt-6">Loading…</p>
        ) : list.length === 0 ? (
          <p className="mt-6 text-navy/70">{filter === 'hidden' ? 'No hidden photos.' : 'No photos yet.'}</p>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {list.slice(0, shown).map((p) => (
              <li key={p.id} className={`overflow-hidden rounded-xl border-2 border-navy bg-white ${p.hidden ? 'opacity-70' : ''}`}>
                <a href={photoUrl(p.path)} target="_blank" rel="noopener noreferrer" className="relative block aspect-square bg-silver">
                  <img src={photoUrl(p.thumb_path)} alt={`Photo by ${p.uploader_name ?? 'a guest'}`} loading="lazy" decoding="async" className={`h-full w-full object-cover ${p.hidden ? 'grayscale' : ''}`} />
                  {p.hidden && <span className="label absolute top-2 left-2 rounded-full bg-[#B01560] px-2 py-1 text-[10px] text-white">Hidden</span>}
                </a>
                <div className="flex items-center gap-2 p-2">
                  <p className="min-w-0 flex-1 text-xs">
                    <span className="block truncate font-bold">{p.uploader_name ?? 'Guest'}</span>
                    <span className="text-navy/60">{formatPhotoTime(p.created_at)}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void toggle(p)}
                    disabled={busyId === p.id}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold disabled:opacity-50 ${p.hidden ? 'bg-electric text-white' : 'border-2 border-[#B01560] text-[#8A0F4B]'}`}
                  >
                    {busyId === p.id ? '…' : p.hidden ? 'Unhide' : 'Hide'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {list.length > shown && (
          <div className="mt-5 text-center">
            <Button variant="secondary" onClick={() => setShown((n) => n + RENDER_STEP)}>
              Show more ({list.length - shown} left)
            </Button>
          </div>
        )}
      </section>
    </div>
  )
}

function StorageCard({ usage, photoCount, onRefresh }: { usage: StorageUsage | null; photoCount: number; onRefresh: () => void }) {
  const used = usage?.bytes ?? 0
  const pct = (used / STORAGE_LIMIT_BYTES) * 100
  const perPhoto = photoCount ? used / photoCount : 0
  const tone = pct > 85 ? 'bg-[#B01560]' : pct > 60 ? 'bg-[#E0A100]' : 'bg-electric'
  return (
    <section className="card" aria-labelledby="storage-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="storage-title" className="font-display text-2xl font-black italic">Storage</h2>
        <button type="button" onClick={onRefresh} className="text-sm font-extrabold underline">Refresh</button>
      </div>
      <p className="mt-3 font-bold">
        {usage ? `${formatBytes(used)} of 1 GB used` : 'Checking…'} <span className="font-semibold text-navy/70">(free plan limit)</span>
      </p>
      <div className="mt-2 h-4 overflow-hidden rounded-full border-2 border-navy bg-cream" role="meter" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={`h-full ${tone}`} style={{ width: `${Math.max(pct, used ? 1 : 0)}%` }} />
      </div>
      {usage && photoCount > 0 && (
        <p className="mt-3 text-sm text-navy/80">
          {photoCount} photos · about {formatBytes(perPhoto)} each (full + thumbnail) · {PHOTO_GOAL} photos ≈ {formatBytes(perPhoto * PHOTO_GOAL)}
        </p>
      )}
    </section>
  )
}

function DownloadCard({ photos }: { photos: Photo[] }) {
  const [includeHidden, setIncludeHidden] = useState(false)
  const [progress, setProgress] = useState<ZipProgress | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const chosen = photos.filter((p) => includeHidden || !p.hidden)

  async function start() {
    const ctrl = new AbortController()
    abort.current = ctrl
    setResult(null)
    setProgress({ phase: 'fetching', done: 0, total: chosen.length, percent: 0 })
    try {
      const { zip, failed } = await buildPhotoZip(chosen, setProgress, ctrl.signal)
      saveBlob(zip, 'sprig-xmas-2026-photos.zip')
      setResult(`Saved ${chosen.length - failed} photos (${formatBytes(zip.size)}).${failed ? ` ${failed} couldn't be downloaded; try again later.` : ''}`)
    } catch (err) {
      setResult(ctrl.signal.aborted ? 'Cancelled.' : `Download failed: ${(err as Error).message}`)
    } finally {
      setProgress(null)
      abort.current = null
    }
  }

  return (
    <section className="card" aria-labelledby="download-title">
      <h2 id="download-title" className="font-display text-2xl font-black italic">Download all</h2>
      <p className="mt-2 text-sm text-navy/80">One zip of the full-size photos, built in this browser. Best on a laptop on Wi-Fi.</p>
      <label className="mt-4 flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={includeHidden} onChange={(e) => setIncludeHidden(e.target.checked)} disabled={!!progress} className="h-5 w-5 accent-electric" />
        Include hidden photos
      </label>
      {progress ? (
        <div className="mt-4">
          <p className="text-sm font-bold" aria-live="polite">
            {progress.phase === 'fetching' ? `Fetching ${progress.done} / ${progress.total}…` : `Zipping… ${Math.round(progress.percent)}%`}
          </p>
          <div className="mt-2 h-3 overflow-hidden rounded-full border-2 border-navy bg-cream" role="progressbar" aria-label="Zip progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress.percent)}>
            <div className="h-full bg-electric transition-[width] duration-200" style={{ width: `${progress.percent}%` }} />
          </div>
          <Button variant="secondary" className="mt-3" onClick={() => abort.current?.abort()}>Cancel</Button>
        </div>
      ) : (
        <Button className="mt-4" onClick={() => void start()} disabled={!chosen.length}>
          Download {chosen.length} photo{chosen.length === 1 ? '' : 's'} (.zip)
        </Button>
      )}
      {result && <p className="mt-3 text-sm font-semibold" role="status">{result}</p>}
    </section>
  )
}
