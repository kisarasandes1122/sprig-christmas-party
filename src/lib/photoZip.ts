import type { Photo } from './database.types'
import { photoFileName, photoUrl } from './photosApi'

export type ZipProgress = { phase: 'fetching' | 'zipping'; done: number; total: number; percent: number }

const PARALLEL = 4

async function fetchWithRetry(url: string, signal: AbortSignal): Promise<Blob> {
  let last: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.blob()
    } catch (err) {
      if (signal.aborted) throw err
      last = err
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
    }
  }
  throw last
}

/**
 * Build one zip of the full-size photos in the browser (JSZip, loaded only
 * when needed). JPEGs are stored, not re-compressed: it's quicker and they
 * wouldn't shrink anyway. ~300 photos is about 120 MB, fine for a laptop.
 */
export async function buildPhotoZip(
  photos: Photo[],
  onProgress: (p: ZipProgress) => void,
  signal: AbortSignal,
): Promise<{ zip: Blob; failed: number }> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const folder = zip.folder('sprig-xmas-2026-photos')!
  const used = new Set<string>()
  let next = 0
  let done = 0
  let failed = 0

  const worker = async () => {
    while (next < photos.length) {
      const p = photos[next++]
      try {
        const blob = await fetchWithRetry(photoUrl(p.path), signal)
        let name = photoFileName(p)
        while (used.has(name)) name = name.replace(/\.jpg$/, '-1.jpg')
        used.add(name)
        folder.file(name, blob, { binary: true, date: new Date(p.created_at) })
      } catch (err) {
        if (signal.aborted) throw err
        failed++
      }
      done++
      onProgress({ phase: 'fetching', done, total: photos.length, percent: (done / photos.length) * 100 })
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, photos.length) }, worker))
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')

  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }, (m) =>
    onProgress({ phase: 'zipping', done: photos.length, total: photos.length, percent: m.percent }),
  )
  return { zip: blob, failed }
}
