import { isImageFile, preparePhoto, type PreparedPhoto } from './imagePipeline'
import { insertPhoto, UploadError, uploadObject } from './photosApi'

export const MAX_BATCH = 30
export const PARALLEL_UPLOADS = 3
/** Waits before automatic retries 2, 3 and 4 (plus a little jitter). */
const BACKOFF_MS = [1000, 3000, 7000]

export type UploadStatus = 'queued' | 'preparing' | 'ready' | 'uploading' | 'waiting' | 'done' | 'failed'

export type UploadItem = {
  key: string
  fileName: string
  status: UploadStatus
  /** 0..1 over both files. */
  progress: number
  error: string | null
  /** Object URL of the thumbnail, once prepared. */
  preview: string | null
  attempts: number
}

type Internal = UploadItem & {
  file: File
  uploaderName: string | null
  prepared: PreparedPhoto | null
  uuid: string
}

export type AddResult = { added: number; notImages: number; overLimit: number }

/** uuid v4, also on plain-http LAN testing where crypto.randomUUID is missing. */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function' && window.isSecureContext) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** Resolves when the browser says it's back online (immediately if it is). */
function waitForOnline(): Promise<void> {
  if (!isOffline()) return Promise.resolve()
  return new Promise((resolve) => window.addEventListener('online', () => resolve(), { once: true }))
}

/**
 * Photo upload queue, outside React (read it with useSyncExternalStore).
 * Photos are prepared one at a time (decoding 12 MP images in parallel can
 * run a phone out of memory), then uploaded PARALLEL_UPLOADS at a time.
 * Transient failures retry automatically with backoff; after that the item
 * shows as failed with a Retry button. Retries reuse the same uuid, and
 * "already exists" counts as success, so nothing is ever stored twice.
 */
export class UploadQueue {
  private items: Internal[] = []
  private snapshot: UploadItem[] = []
  private listeners = new Set<() => void>()
  private preparing = false
  private uploading = 0
  private seq = 0
  private doneSinceNotice = 0
  private onPhotoAdded: () => void = () => {}
  private onBatchDone: (added: number, failed: number) => void = () => {}

  setHandlers(h: { onPhotoAdded: () => void; onBatchDone: (added: number, failed: number) => void }) {
    this.onPhotoAdded = h.onPhotoAdded
    this.onBatchDone = h.onBatchDone
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  getSnapshot = () => this.snapshot

  get busy() {
    return this.items.some((i) => !['done', 'failed'].includes(i.status))
  }

  private emit() {
    this.snapshot = this.items.map(({ key, fileName, status, progress, error, preview, attempts }) => ({
      key, fileName, status, progress, error, preview, attempts,
    }))
    this.listeners.forEach((l) => l())
  }

  private patch(item: Internal, change: Partial<Internal>) {
    Object.assign(item, change)
    this.emit()
  }

  add(files: Iterable<File>, uploaderName: string | null): AddResult {
    const all = [...files]
    const images = all.filter(isImageFile)
    const active = this.items.filter((i) => i.status !== 'done' && i.status !== 'failed').length
    const room = Math.max(0, MAX_BATCH - active)
    const take = images.slice(0, room)
    for (const file of take) {
      this.items.push({
        key: `u${++this.seq}`,
        fileName: file.name || 'photo',
        status: 'queued',
        progress: 0,
        error: null,
        preview: null,
        attempts: 0,
        file,
        uploaderName,
        prepared: null,
        uuid: uuid(),
      })
    }
    this.emit()
    this.pump()
    return { added: take.length, notImages: all.length - images.length, overLimit: images.length - take.length }
  }

  retry(key: string) {
    const item = this.items.find((i) => i.key === key)
    if (!item || item.status !== 'failed') return
    this.patch(item, { status: item.prepared ? 'ready' : 'queued', error: null, attempts: 0, progress: 0 })
    this.pump()
  }

  retryAllFailed() {
    for (const i of this.items) if (i.status === 'failed') Object.assign(i, { status: i.prepared ? 'ready' : 'queued', error: null, attempts: 0, progress: 0 })
    this.emit()
    this.pump()
  }

  /** Drop finished items from the list (keeps failed ones). */
  clearDone() {
    for (const i of this.items) if (i.status === 'done' && i.preview) URL.revokeObjectURL(i.preview)
    this.items = this.items.filter((i) => i.status !== 'done')
    this.emit()
  }

  dismissFailed(key: string) {
    const item = this.items.find((i) => i.key === key)
    if (item?.preview) URL.revokeObjectURL(item.preview)
    this.items = this.items.filter((i) => i.key !== key)
    this.emit()
    this.checkBatchDone()
  }

  private pump() {
    void this.prepareNext()
    while (this.uploading < PARALLEL_UPLOADS) {
      const next = this.items.find((i) => i.status === 'ready')
      if (!next) break
      this.uploading++
      void this.upload(next).finally(() => {
        this.uploading--
        this.pump()
      })
    }
  }

  private async prepareNext() {
    if (this.preparing) return
    const item = this.items.find((i) => i.status === 'queued')
    if (!item) return
    // Stay a little ahead of the uploads, not the whole batch ahead (memory).
    const readyAhead = this.items.filter((i) => i.status === 'ready').length
    if (readyAhead >= PARALLEL_UPLOADS) return
    this.preparing = true
    this.patch(item, { status: 'preparing' })
    try {
      const prepared = await preparePhoto(item.file)
      this.patch(item, { status: 'ready', prepared, preview: URL.createObjectURL(prepared.thumb) })
    } catch (err) {
      this.patch(item, { status: 'failed', error: (err as Error).message || "Couldn't read this image" })
      this.checkBatchDone()
    } finally {
      this.preparing = false
    }
    this.pump()
  }

  private async upload(item: Internal) {
    const p = item.prepared!
    const total = p.full.size + p.thumb.size
    let fullDone = 0
    let thumbDone = 0
    const report = () => this.patch(item, { progress: Math.min(0.98, (fullDone + thumbDone) / total) })
    const path = `originals/${item.uuid}.jpg`
    const thumbPath = `thumbs/${item.uuid}.jpg`

    for (;;) {
      if (isOffline()) {
        // Venue Wi-Fi dropped: wait for it instead of burning retries.
        this.patch(item, { status: 'waiting', error: "You're offline. Waiting for a connection…" })
        await waitForOnline()
      }
      item.attempts++
      this.patch(item, { status: 'uploading', error: null })
      try {
        await Promise.all([
          uploadObject(path, p.full, (n) => { fullDone = n; report() }),
          uploadObject(thumbPath, p.thumb, (n) => { thumbDone = n; report() }),
        ])
        await insertPhoto({ path, thumb_path: thumbPath, uploader_name: item.uploaderName, width: p.width, height: p.height })
        this.patch(item, { status: 'done', progress: 1, prepared: null })
        this.doneSinceNotice++
        this.onPhotoAdded()
        break
      } catch (err) {
        const e = err instanceof UploadError ? err : new UploadError((err as Error).message, true)
        if (e.retryable && item.attempts <= BACKOFF_MS.length) {
          this.patch(item, { status: 'waiting', error: `${e.message}. Retrying…` })
          await sleep(BACKOFF_MS[item.attempts - 1] + Math.random() * 400)
          fullDone = 0
          thumbDone = 0
          continue
        }
        this.patch(item, { status: 'failed', error: e.message })
        break
      }
    }
    this.checkBatchDone()
  }

  private checkBatchDone() {
    if (this.busy) return
    const failed = this.items.filter((i) => i.status === 'failed').length
    if (this.doneSinceNotice || failed) {
      this.onBatchDone(this.doneSinceNotice, failed)
      this.doneSinceNotice = 0
    }
  }
}
