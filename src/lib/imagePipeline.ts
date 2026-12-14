/**
 * Photo preparation, in the browser, before upload:
 *   decode (HEIC/HEIF via a lazily loaded converter when the browser can't)
 *   -> upright (EXIF orientation) -> full JPEG (max 1600 px, ~300-500 KB)
 *   -> thumbnail JPEG (max 480 px, < 60 KB).
 * Re-encoding through a canvas also strips all metadata (GPS etc.).
 *
 * The pure helpers at the top are unit-tested in imagePipeline.test.ts.
 */

export const FULL_MAX = 1600
export const THUMB_MAX = 480
/** Aim for 300-500 KB; anything up to this is accepted after the quality ladder. */
export const FULL_TARGET_BYTES = 500 * 1024
export const FULL_HARD_MAX_BYTES = 600 * 1024
export const THUMB_TARGET_BYTES = 60 * 1024
const FULL_QUALITIES = [0.8, 0.72, 0.64]
const THUMB_QUALITIES = [0.72, 0.62, 0.52, 0.42]

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i

/** True for anything we should try to process (the picker's MIME type can be empty). */
export function isImageFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('image/') || IMAGE_EXT.test(file.name)
}

export function isHeicFile(file: { name: string; type: string }): boolean {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

/** Scale (w, h) down to fit in a max x max box; never scales up. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

/** Size as displayed once an EXIF orientation is applied (5-8 swap the axes). */
export function orientedSize(w: number, h: number, orientation: number): { width: number; height: number } {
  return orientation >= 5 && orientation <= 8 ? { width: h, height: w } : { width: w, height: h }
}

export type JpegInfo = { orientation: number; width: number; height: number }

/**
 * Read EXIF orientation and the stored pixel size from a JPEG's first bytes.
 * Returns null for non-JPEG data. orientation defaults to 1.
 */
export function readJpegInfo(bytes: Uint8Array): JpegInfo | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let orientation = 1
  let width = 0
  let height = 0
  let p = 2
  while (p + 4 <= bytes.length) {
    if (bytes[p] !== 0xff) return width ? { orientation, width, height } : null
    const marker = bytes[p + 1]
    if (marker === 0xff) {
      p++ // fill byte
      continue
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      p += 2
      continue
    }
    const len = view.getUint16(p + 2)
    const start = p + 4
    if (marker === 0xe1 && start + 14 <= bytes.length && view.getUint32(start) === 0x45786966 /* Exif */) {
      orientation = readExifOrientation(view, start + 6) ?? orientation
    } else if (isSof(marker) && start + 5 <= bytes.length) {
      height = view.getUint16(start + 1)
      width = view.getUint16(start + 3)
    }
    if (marker === 0xda) break // start of scan: no more headers
    p = start + len - 2
  }
  return width ? { orientation, width, height } : { orientation, width: 0, height: 0 }
}

function isSof(m: number) {
  return m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc
}

function readExifOrientation(view: DataView, tiff: number): number | null {
  if (tiff + 8 > view.byteLength) return null
  const order = view.getUint16(tiff)
  const le = order === 0x4949
  if (!le && order !== 0x4d4d) return null
  const ifd = tiff + view.getUint32(tiff + 4, le)
  if (ifd + 2 > view.byteLength) return null
  const count = view.getUint16(ifd, le)
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > view.byteLength) return null
    if (view.getUint16(entry, le) === 0x0112) {
      const v = view.getUint16(entry + 8, le)
      return v >= 1 && v <= 8 ? v : 1
    }
  }
  return null
}

/**
 * Whether we must rotate by hand. All current browsers apply EXIF orientation
 * when decoding; we only step in if this one clearly didn't (old engines):
 * it doesn't support CSS image-orientation, or a 90-degree photo came out
 * with its stored, unrotated size.
 */
export function needsManualOrientation(
  info: JpegInfo | null,
  decoded: { width: number; height: number },
  cssOrientationSupported: boolean,
): boolean {
  if (!info || info.orientation <= 1 || !info.width) return false
  if (!cssOrientationSupported) return true
  if (info.orientation >= 5 && info.width !== info.height) {
    return decoded.width === info.width && decoded.height === info.height
  }
  return false
}

/* ---------------------------------------------------------------------------
 * Browser-only part
 * ------------------------------------------------------------------------- */

export type PreparedPhoto = {
  full: Blob
  thumb: Blob
  width: number
  height: number
}

export type Source = { image: CanvasImageSource; width: number; height: number; close: () => void }

async function decodeWithBrowser(blob: Blob): Promise<Source> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(blob)
      return { image: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      // fall through to <img>, which some engines decode more formats with
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} }
  } finally {
    URL.revokeObjectURL(url)
  }
}

let heicModule: Promise<typeof import('heic-to/csp')> | null = null

/** Decode any supported file, converting HEIC/HEIF only when the browser can't. */
async function decode(file: File): Promise<Source> {
  try {
    return await decodeWithBrowser(file)
  } catch (err) {
    if (!isHeicFile(file)) throw err
  }
  // The CSP build: no eval / new Function, so the strict Content Security Policy holds.
  heicModule ??= import('heic-to/csp')
  const { heicTo } = await heicModule
  const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 })
  return decodeWithBrowser(jpeg)
}

function newCanvas(width: number, height: number) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return { c, ctx }
}

/** Free canvas memory right away (iOS Safari keeps it otherwise). */
function release(c: HTMLCanvasElement) {
  c.width = 0
  c.height = 0
}

function toJpeg(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode JPEG'))), 'image/jpeg', quality),
  )
}

async function encodeUnder(c: HTMLCanvasElement, qualities: number[], target: number): Promise<Blob> {
  let blob: Blob | null = null
  for (const q of qualities) {
    blob = await toJpeg(c, q)
    if (blob.size <= target) return blob
  }
  return blob!
}

/** Draw `src` upright into a canvas of at most `max` px, applying `orientation` by hand if asked. */
export function drawUpright(src: Source, orientation: number, max: number) {
  const upright = orientedSize(src.width, src.height, orientation)
  const out = fitWithin(upright.width, upright.height, max)
  const { c, ctx } = newCanvas(out.width, out.height)
  // Size to draw the stored (unrotated) pixels at:
  const w = orientation >= 5 ? out.height : out.width
  const h = orientation >= 5 ? out.width : out.height
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, w, 0); break
    case 3: ctx.transform(-1, 0, 0, -1, w, h); break
    case 4: ctx.transform(1, 0, 0, -1, 0, h); break
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break
    case 6: ctx.transform(0, 1, -1, 0, h, 0); break
    case 7: ctx.transform(0, -1, -1, 0, h, w); break
    case 8: ctx.transform(0, -1, 1, 0, 0, w); break
  }
  ctx.drawImage(src.image, 0, 0, w, h)
  return c
}

/**
 * Turn a picked file into the two JPEGs we upload. Throws a friendly Error
 * if the file can't be read as an image.
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  let info: JpegInfo | null = null
  if (/jpe?g/i.test(file.type) || /\.jpe?g$/i.test(file.name)) {
    info = readJpegInfo(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer()))
  }

  let src: Source
  try {
    src = await decode(file)
  } catch {
    throw new Error(isHeicFile(file) ? "Couldn't convert this HEIC photo" : "Couldn't read this image")
  }

  try {
    const cssOk = typeof CSS !== 'undefined' && CSS.supports?.('image-orientation', 'from-image')
    const orientation = needsManualOrientation(info, src, cssOk) ? info!.orientation : 1

    let fullCanvas = drawUpright(src, orientation, FULL_MAX)
    let full = await encodeUnder(fullCanvas, FULL_QUALITIES, FULL_TARGET_BYTES)
    if (full.size > FULL_HARD_MAX_BYTES) {
      // Very detailed shot: a little smaller beats a lot blockier.
      release(fullCanvas)
      fullCanvas = drawUpright(src, orientation, 1280)
      full = await encodeUnder(fullCanvas, [0.72, 0.64], FULL_TARGET_BYTES)
    }

    const t = fitWithin(fullCanvas.width, fullCanvas.height, THUMB_MAX)
    const { c: thumbCanvas, ctx } = newCanvas(t.width, t.height)
    ctx.drawImage(fullCanvas, 0, 0, t.width, t.height)
    const thumb = await encodeUnder(thumbCanvas, THUMB_QUALITIES, THUMB_TARGET_BYTES)

    const result = { full, thumb, width: fullCanvas.width, height: fullCanvas.height }
    release(fullCanvas)
    release(thumbCanvas)
    return result
  } finally {
    src.close()
  }
}
