import type { Photo, StorageUsage } from './database.types'
import { getSupabase } from './supabase'
import { rpc, toApiError } from './teamsApi'

export const BUCKET = 'party-photos'
export const PHOTO_GOAL = 300
export const PAGE_SIZE = 40
/** Free plan storage limit, for the admin meter. */
export const STORAGE_LIMIT_BYTES = 1024 ** 3
/** One Realtime channel name for the gallery, slideshow and admin. */
export const LIVE_CHANNEL = 'photos-live'
/**
 * Broadcast event the admin sends after hiding / unhiding a photo. Realtime
 * applies RLS, so viewers never get the UPDATE that hides a photo; this is a
 * hint to re-check that photo. Viewers always verify with a real query, so a
 * fake hint can't show a hidden photo or hide one for good.
 */
export const VISIBILITY_EVENT = 'photo-visibility'

export type GalleryPhoto = Pick<Photo, 'id' | 'path' | 'thumb_path' | 'uploader_name' | 'width' | 'height' | 'created_at'>
const COLUMNS = 'id, path, thumb_path, uploader_name, width, height, created_at'

/** Public URL of an object in the photos bucket. */
export function photoUrl(path: string): string {
  return getSupabase().storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

/** Width / height, falling back to 4:3 for rows without a size. */
export function aspectOf(p: Pick<Photo, 'width' | 'height'>): number {
  return p.width && p.height ? p.width / p.height : 4 / 3
}

/* Reads ------------------------------------------------------------------- */

/** Newest first. `before` = created_at of the last photo already shown. */
export async function fetchPhotoPage(before?: string, limit = PAGE_SIZE): Promise<GalleryPhoto[]> {
  let q = getSupabase().from('photos').select(COLUMNS).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit)
  if (before) q = q.lt('created_at', before)
  return rpc(q)
}

/** Photos added after `after` (to catch up after a reconnect). */
export async function fetchPhotosAfter(after: string): Promise<GalleryPhoto[]> {
  return rpc(getSupabase().from('photos').select(COLUMNS).gt('created_at', after).order('created_at', { ascending: false }).limit(200))
}

/** The given photos, if (still) visible to the public. */
export async function fetchPhotosById(ids: string[]): Promise<GalleryPhoto[]> {
  if (!ids.length) return []
  return rpc(getSupabase().from('photos').select(COLUMNS).in('id', ids))
}

export async function fetchPhotoCount(): Promise<number> {
  try {
    const { count, error } = await getSupabase().from('photos').select('id', { count: 'exact', head: true })
    if (error) throw error
    return count ?? 0
  } catch (err) {
    throw toApiError(err)
  }
}

/** Every visible photo, newest first (slideshow). */
export async function fetchAllPhotos(): Promise<GalleryPhoto[]> {
  const all: GalleryPhoto[] = []
  for (;;) {
    const page = await fetchPhotoPage(all.at(-1)?.created_at, 200)
    all.push(...page)
    if (page.length < 200) return all
  }
}

/* Upload -------------------------------------------------------------------- */

export class UploadError extends Error {
  readonly retryable: boolean
  constructor(message: string, retryable: boolean) {
    super(message)
    this.name = 'UploadError'
    this.retryable = retryable
  }
}

/**
 * Upload one object with progress (supabase-js has no progress events, so
 * this is a plain XHR to the same Storage endpoint, with the anon key).
 * Never overwrites (x-upsert: false). "Already exists" counts as success:
 * the name is a fresh uuid, so it can only be our own earlier attempt whose
 * response got lost.
 */
export function uploadObject(path: string, blob: Blob, onProgress: (loaded: number) => void, signal?: AbortSignal): Promise<void> {
  getSupabase() // throws a clear error if the env is missing
  const base = import.meta.env.VITE_SUPABASE_URL!.trim().replace(/\/$/, '')
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY!.trim()
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${base}/storage/v1/object/${BUCKET}/${path}`)
    xhr.setRequestHeader('authorization', `Bearer ${key}`)
    xhr.setRequestHeader('apikey', key)
    xhr.setRequestHeader('content-type', 'image/jpeg')
    xhr.setRequestHeader('x-upsert', 'false')
    // Names are unique uuids and never change, so browsers may cache for a year.
    xhr.setRequestHeader('cache-control', 'max-age=31536000')
    xhr.timeout = 120_000
    xhr.upload.onprogress = (e) => onProgress(e.loaded)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let body: { statusCode?: string; error?: string; message?: string } = {}
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* not JSON */
      }
      const code = Number(body.statusCode ?? xhr.status)
      if (code === 409 || xhr.status === 409 || /already exists|duplicate/i.test(`${body.error} ${body.message}`)) return resolve()
      const retryable = xhr.status >= 500 || xhr.status === 408 || xhr.status === 429 || code === 429
      reject(new UploadError(body.message || `Upload failed (${xhr.status})`, retryable))
    }
    xhr.onerror = () => reject(new UploadError('Network problem', true))
    xhr.ontimeout = () => reject(new UploadError('Upload timed out', true))
    xhr.onabort = () => reject(new UploadError('Cancelled', false))
    signal?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(blob)
  })
}

/** Add the photo row once both files are stored. A duplicate means an earlier attempt landed. */
export async function insertPhoto(row: { path: string; thumb_path: string; uploader_name: string | null; width: number; height: number }) {
  try {
    const { error } = await getSupabase().from('photos').insert(row)
    if (error && error.code !== '23505') throw error
  } catch (err) {
    const e = toApiError(err)
    throw new UploadError(e.message, e.kind === 'network' || e.kind === 'unknown')
  }
}

/* Admin ------------------------------------------------------------------------- */

export async function adminListPhotos(pin: string): Promise<Photo[]> {
  return rpc(getSupabase().rpc('admin_list_photos', { p_pin: pin }))
}

export async function setPhotoHidden(pin: string, id: string, hidden: boolean): Promise<Photo> {
  return rpc(getSupabase().rpc('set_photo_hidden', { p_pin: pin, p_photo_id: id, p_hidden: hidden }))
}

export async function adminStorageUsage(pin: string): Promise<StorageUsage> {
  const rows = await rpc(getSupabase().rpc('admin_storage_usage', { p_pin: pin }))
  const r = rows[0] ?? { objects: 0, bytes: 0, original_bytes: 0, thumb_bytes: 0 }
  // bigint arrives as a number or a string depending on size; normalise.
  return { objects: Number(r.objects), bytes: Number(r.bytes), original_bytes: Number(r.original_bytes), thumb_bytes: Number(r.thumb_bytes) }
}

/* Formatting ---------------------------------------------------------------------- */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Colombo' })
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' })

/** "2:41 pm", or "17 Dec, 2:41 pm" when it wasn't today (party time zone). */
export function formatPhotoTime(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const sameDay = dayFmt.format(d) === dayFmt.format(now)
  return sameDay ? timeFmt.format(d) : `${dayFmt.format(d)}, ${timeFmt.format(d)}`
}

/** Download name: sprig-xmas_2026-12-18_14-41_Amaya_ab12cd34.jpg (party time zone). */
export function photoFileName(p: Pick<Photo, 'id' | 'created_at' | 'uploader_name'>): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(p.created_at))
  const v = (t: string) => parts.find((x) => x.type === t)?.value ?? '00'
  const who = (p.uploader_name ?? '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
  return ['sprig-xmas', `${v('year')}-${v('month')}-${v('day')}`, `${v('hour')}-${v('minute')}`, who, p.id.slice(0, 8)].filter(Boolean).join('_') + '.jpg'
}

/** Save a photo's full JPEG to the device. */
export async function downloadPhoto(p: Pick<Photo, 'id' | 'path' | 'created_at' | 'uploader_name'>): Promise<void> {
  const res = await fetch(photoUrl(p.path))
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  saveBlob(await res.blob(), photoFileName(p))
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
