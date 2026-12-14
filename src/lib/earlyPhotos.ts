/**
 * Starts the Photos page's first request from the main bundle, before the page
 * chunk and supabase-js have even downloaded (plain fetch, same query as
 * fetchPhotoPage). The page picks the result up if it's fresh; otherwise it
 * just asks again. Saves a round of waiting on slow phones (faster first photo).
 */
type Row = { id: string; path: string; thumb_path: string; uploader_name: string | null; width: number | null; height: number | null; created_at: string }

let early: { at: number; promise: Promise<Row[]> } | null = null

const BUCKET = 'party-photos'
const PUBLIC_BASE = `${String(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/`

/** Public URL of a stored photo file (plain string, no supabase-js needed). */
export function publicPhotoUrl(path: string): string {
  return PUBLIC_BASE + path
}

/** Start downloading the first thumbnails now, so they're ready when the gallery renders. */
function preloadThumbs(rows: Row[], count: number) {
  for (const row of rows.slice(0, count)) {
    const link = document.createElement('link')
    link.rel = 'preload'
    link.as = 'image'
    link.href = publicPhotoUrl(row.thumb_path)
    link.setAttribute('fetchpriority', 'high')
    document.head.append(link)
  }
}

export function prefetchFirstPhotoPage(limit: number) {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (!url || !key) return
  const q = new URLSearchParams({
    select: 'id,path,thumb_path,uploader_name,width,height,created_at',
    order: 'created_at.desc,id.desc',
    limit: String(limit),
  })
  const promise = fetch(`${url.replace(/\/+$/, '')}/rest/v1/photos?${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json() as Promise<Row[]>
  })
  promise.then((rows) => preloadThumbs(rows, 4), () => {})
  promise.catch(() => {}) // the page retries through supabase-js if this fails
  early = { at: Date.now(), promise }
}

/** The prefetched first page, once, if it's under 15 s old. */
export function takeEarlyFirstPage(): Promise<Row[]> | null {
  const e = early
  early = null
  return e && Date.now() - e.at < 15_000 ? e.promise : null
}
