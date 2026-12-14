import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import { MAX_BATCH, type UploadItem, UploadQueue } from '../../lib/uploadQueue'

const NAME_KEY = 'sprig-photo-name'

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

type Props = {
  /** A photo row was saved (refresh the gallery even if Realtime is down). */
  onPhotoAdded: () => void
  onToast: (message: string) => void
}

/** Floating "Add photos" button, the picker sheet, and the upload progress panel. */
export function PhotoUploader({ onPhotoAdded, onToast }: Props) {
  const [queue] = useState(() => new UploadQueue())
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const [name, setName] = useState(readName)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    queue.setHandlers({
      onPhotoAdded,
      onBatchDone: (added, failed) => {
        if (failed) onToast(`${added ? `${added} added. ` : ''}${failed} didn't upload: tap Retry`)
        else onToast(`Added to the dump! 🪩${added > 1 ? ` (${added} photos)` : ''}`)
      },
    })
  }, [queue, onPhotoAdded, onToast])

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (sheetOpen && !d.open) d.showModal()
    if (!sheetOpen && d.open) d.close()
  }, [sheetOpen])

  // Don't lose uploads by closing the tab mid-batch.
  const busy = items.some((i) => i.status !== 'done' && i.status !== 'failed')
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  const onName = (value: string) => {
    setName(value)
    try {
      if (value.trim()) localStorage.setItem(NAME_KEY, value.trim())
      else localStorage.removeItem(NAME_KEY)
    } catch {
      /* private mode */
    }
  }

  const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? [...e.target.files] : []
    e.target.value = '' // same file can be picked again later
    if (!files.length) return
    setSheetOpen(false)
    setCollapsed(false)
    const r = queue.add(files, name.trim().slice(0, 40) || null)
    const notes = [
      r.notImages && `${r.notImages} ${r.notImages === 1 ? 'file isn’t a photo' : 'files aren’t photos'}, skipped`,
      r.overLimit && `Only ${MAX_BATCH} at a time: add the other ${r.overLimit} next`,
    ].filter(Boolean)
    if (notes.length) onToast(notes.join('. '))
  }

  const done = items.filter((i) => i.status === 'done').length
  const failed = items.filter((i) => i.status === 'failed').length
  const overall = items.length ? items.reduce((sum, i) => sum + (i.status === 'done' ? 1 : i.progress), 0) / items.length : 0

  return (
    <>
      <div className="fixed right-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 flex max-w-[calc(100vw-1.5rem)] flex-col items-end gap-3 md:right-6 md:bottom-6">
        {items.length > 0 && (
          <section aria-label="Uploads" className="w-[min(92vw,380px)] rounded-2xl border-2 border-navy bg-white shadow-[4px_4px_0_0_var(--color-navy)]">
            <header className="flex items-center gap-2 px-4 pt-3">
              <p className="min-w-0 flex-1 text-sm font-extrabold" aria-live="polite">
                {busy ? `Uploading ${done + 1 > items.length ? items.length : done + 1} of ${items.length}…` : failed ? `${done} added · ${failed} failed` : `All done: ${done} added 🪩`}
              </p>
              {failed > 0 && !busy && (
                <button type="button" onClick={() => queue.retryAllFailed()} className="rounded-full bg-electric px-3 py-1 text-xs font-extrabold text-white">
                  Retry all
                </button>
              )}
              {!busy && done > 0 && (
                <button type="button" onClick={() => queue.clearDone()} className="rounded-full border-2 border-navy px-3 py-1 text-xs font-extrabold">
                  Clear
                </button>
              )}
              <button type="button" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed} className="rounded-full px-2 py-1 text-xs font-extrabold text-navy/70 underline">
                {collapsed ? 'Show' : 'Hide'}
              </button>
            </header>
            <div className="mx-4 mt-2 mb-3 h-2 overflow-hidden rounded-full bg-silver" role="progressbar" aria-label="Overall upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overall * 100)}>
              <div className="h-full rounded-full bg-electric transition-[width] duration-300" style={{ width: `${overall * 100}%` }} />
            </div>
            {!collapsed && (
              <ul className="max-h-[38vh] overflow-y-auto border-t-2 border-navy/10 px-2 py-2">
                {items.map((item) => (
                  <Row key={item.key} item={item} onRetry={() => queue.retry(item.key)} onDismiss={() => queue.dismissFailed(item.key)} />
                ))}
              </ul>
            )}
          </section>
        )}
        <button type="button" onClick={() => setSheetOpen(true)} className="btn-primary flex items-center gap-2 py-4 text-base">
          <span aria-hidden="true" className="text-xl leading-none">＋</span> Add photos
        </button>
      </div>

      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault()
          setSheetOpen(false)
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSheetOpen(false)
        }}
        aria-labelledby="add-photos-title"
        className="card mx-auto mt-auto mb-0 w-full max-w-md rounded-b-none p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] backdrop:bg-navy/60 sm:m-auto sm:rounded-3xl"
      >
        <h2 id="add-photos-title" className="font-display text-3xl font-black italic">Add to the dump</h2>
        <label className="mt-5 block">
          <span className="label text-electric-ink">Your name (optional)</span>
          <input
            type="text"
            value={name}
            maxLength={40}
            autoComplete="given-name"
            onChange={(e) => onName(e.target.value)}
            placeholder="So people know who took it"
            className="mt-2 w-full rounded-xl border-2 border-navy px-4 py-3 text-base font-semibold"
          />
        </label>
        <div className="mt-5 grid gap-3">
          <label className="btn-primary flex cursor-pointer items-center justify-center gap-2 py-4 text-base focus-within:outline-4 focus-within:outline-offset-2 focus-within:outline-electric">
            <span aria-hidden="true">📷</span> Take photo
            <input type="file" accept="image/*" capture="environment" onChange={onFiles} className="sr-only" data-testid="photo-camera" />
          </label>
          <label className="btn-secondary flex cursor-pointer items-center justify-center gap-2 py-4 text-base focus-within:outline-4 focus-within:outline-offset-2 focus-within:outline-electric">
            <span aria-hidden="true">🖼️</span> Choose from gallery
            <input type="file" accept="image/*,.heic,.heif" multiple onChange={onFiles} className="sr-only" data-testid="photo-gallery" />
          </label>
        </div>
        <p className="mt-4 text-sm text-navy/75">
          Up to {MAX_BATCH} at a time. Photos are shrunk on your phone first, so uploads are quick even on mobile data. Location data is removed.
        </p>
        <button type="button" onClick={() => setSheetOpen(false)} className="mt-4 w-full rounded-full py-2 text-sm font-extrabold underline">
          Cancel
        </button>
      </dialog>
    </>
  )
}

const STATUS_TEXT: Record<UploadItem['status'], string> = {
  queued: 'Waiting…',
  preparing: 'Shrinking…',
  ready: 'Ready',
  uploading: 'Uploading',
  waiting: 'Retrying…',
  done: 'Added ✓',
  failed: 'Failed',
}

function Row({ item, onRetry, onDismiss }: { item: UploadItem; onRetry: () => void; onDismiss: () => void }) {
  return (
    <li className="flex items-center gap-3 rounded-xl px-2 py-2" data-status={item.status}>
      <span className="photo-skeleton block h-11 w-11 shrink-0 overflow-hidden rounded-lg border-2 border-navy">
        {item.preview && <img src={item.preview} alt="" className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{item.fileName}</span>
        <span className={`block text-xs font-bold ${item.status === 'failed' ? 'text-[#B01560]' : 'text-navy/70'}`}>
          {item.status === 'uploading' ? `Uploading ${Math.round(item.progress * 100)}%` : item.status === 'failed' ? `Failed: ${item.error ?? 'unknown error'}` : item.status === 'waiting' ? item.error : STATUS_TEXT[item.status]}
        </span>
        {(item.status === 'uploading' || item.status === 'waiting') && (
          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-silver">
            <span className="block h-full bg-electric transition-[width] duration-200" style={{ width: `${item.progress * 100}%` }} />
          </span>
        )}
      </span>
      {item.status === 'failed' && (
        <span className="flex shrink-0 gap-1">
          <button type="button" onClick={onRetry} className="rounded-full bg-electric px-3 py-1.5 text-xs font-extrabold text-white">
            Retry
          </button>
          <button type="button" onClick={onDismiss} aria-label={`Remove ${item.fileName}`} className="rounded-full px-2 text-lg leading-none text-navy/60">
            ×
          </button>
        </span>
      )}
    </li>
  )
}
