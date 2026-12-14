/**
 * Helpers shared by the launch / load / reset / export scripts.
 * Everything goes through the public anon key; privileged calls carry the PIN.
 */
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import jpeg from 'jpeg-js'
import type { anonClient } from './env'

export type Db = ReturnType<typeof anonClient>
export const BUCKET = 'party-photos'

/** Call a database function; throw with its message on error. */
export async function rpc<T = unknown>(db: Db, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await (db.rpc as unknown as (f: string, a: object) => Promise<{ data: T; error: { message: string } | null }>)(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

/** Run fn over items with at most `n` at a time. */
export async function pool<T, R>(items: T[], n: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
      }
    }),
  )
  return out
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Ask the operator to type an exact phrase. `--yes` on the command line skips it. */
export async function confirmPhrase(question: string, phrase: string): Promise<boolean> {
  if (process.argv.includes('--yes')) return true
  const rl = createInterface({ input: stdin, output: stdout })
  const answer = (await rl.question(`${question}\nType ${phrase} to continue: `)).trim()
  rl.close()
  return answer === phrase
}

/** Mulberry32: small seeded PRNG so test images are reproducible. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A photo-like JPEG: soft colour gradients, blobs and grain. With the defaults a
 * 1600x1200 image lands around 300-450 KB, like a resized phone photo.
 */
export function makeJpeg(width: number, height: number, seed: number, quality = 80, grain = 14): Buffer {
  const rand = rng(seed)
  const data = Buffer.alloc(width * height * 4)
  const hue = rand() * 6.28
  const blobs = Array.from({ length: 7 }, () => ({ x: rand() * width, y: rand() * height, r: (0.1 + rand() * 0.3) * width, c: [rand() * 255, rand() * 255, rand() * 255] }))
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 128 + 90 * Math.sin(hue + x / width * 3)
      let g = 128 + 90 * Math.sin(hue + 2 + y / height * 3)
      let b = 128 + 90 * Math.sin(hue + 4 + (x + y) / (width + height) * 4)
      for (const bl of blobs) {
        const d = Math.hypot(x - bl.x, y - bl.y) / bl.r
        if (d < 1) {
          const k = (1 - d) * 0.8
          r += (bl.c[0] - r) * k
          g += (bl.c[1] - g) * k
          b += (bl.c[2] - b) * k
        }
      }
      const n = (rand() - 0.5) * grain * 2
      const i = (y * width + x) * 4
      data[i] = r + n
      data[i + 1] = g + n
      data[i + 2] = b + n
      data[i + 3] = 255
    }
  }
  return jpeg.encode({ data, width, height }, quality).data
}

export type TestPhoto = { full: Buffer; thumb: Buffer; width: number; height: number }

/** A set of distinct full+thumb pairs to upload over and over (unique paths each time). */
export function makePhotoSet(count: number, seedBase = 1): TestPhoto[] {
  return Array.from({ length: count }, (_, i) => {
    const portrait = i % 3 === 1
    const [w, h] = portrait ? [1200, 1600] : [1600, 1200]
    return {
      full: makeJpeg(w, h, seedBase + i),
      thumb: makeJpeg(portrait ? 360 : 480, portrait ? 480 : 360, seedBase + i, 72, 6),
      width: w,
      height: h,
    }
  })
}

/**
 * Upload one photo exactly like the site does: both files, then the row.
 * Same uuid on every retry; "already exists" counts as done. Returns attempts used.
 */
export async function uploadPhoto(db: Db, photo: TestPhoto, uploaderName: string | null, retries = 3): Promise<number> {
  const id = randomUUID()
  const path = `originals/${id}.jpg`
  const thumbPath = `thumbs/${id}.jpg`
  const put = async (name: string, body: Buffer) => {
    const { error } = await db.storage.from(BUCKET).upload(name, body, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' })
    if (error && !/already exists|duplicate/i.test(error.message)) throw error
  }
  for (let attempt = 1; ; attempt++) {
    try {
      await Promise.all([put(path, photo.full), put(thumbPath, photo.thumb)])
      const { error } = await db.from('photos').insert({ path, thumb_path: thumbPath, uploader_name: uploaderName, width: photo.width, height: photo.height })
      if (error && error.code !== '23505') throw error
      return attempt
    } catch (e) {
      if (attempt > retries) throw e
      await sleep([1000, 3000, 7000][attempt - 1] + Math.random() * 400)
    }
  }
}

export type StorageObject = { name: string; bytes: number; in_use: boolean }

/** Every object in the bucket (admin function, paged). */
export async function listStorage(db: Db, pin: string): Promise<StorageObject[]> {
  const all: StorageObject[] = []
  for (let after = ''; ; ) {
    const page = await rpc<StorageObject[]>(db, 'admin_list_storage_objects', { p_pin: pin, p_after: after, p_limit: 1000 })
    all.push(...page.map((o) => ({ ...o, bytes: Number(o.bytes) })))
    if (page.length < 1000) return all
    after = page[page.length - 1].name
  }
}

/**
 * Delete every file no photo uses. Only works while the purge window that
 * admin_reset_event opens is still open (15 min). Returns how many were removed.
 */
export async function purgeOrphanFiles(db: Db, pin: string, log = (s: string) => console.log(s)): Promise<{ removed: number; left: number }> {
  const orphans = (await listStorage(db, pin)).filter((o) => !o.in_use).map((o) => o.name)
  let removed = 0
  for (let i = 0; i < orphans.length; i += 100) {
    const batch = orphans.slice(i, i + 100)
    const { data, error } = await db.storage.from(BUCKET).remove(batch)
    if (error) throw new Error(`Deleting files failed: ${error.message}`)
    removed += data?.length ?? 0
    log(`  deleted ${removed} / ${orphans.length} files`)
  }
  const left = (await listStorage(db, pin)).length
  return { removed, left }
}

export const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]
}

export type UploadRun = { ok: number; failures: string[]; retried: number; times: number[]; seconds: number }

/**
 * `users` phones each upload every photo in `set`, all phones at once,
 * 3 uploads at a time per phone (like the site). Needs only the anon key.
 */
export async function simulateUploads(makeClient: () => Db, users: number, set: TestPhoto[], log = (s: string) => console.log(s)): Promise<UploadRun> {
  const started = Date.now()
  const run: UploadRun = { ok: 0, failures: [], retried: 0, times: [], seconds: 0 }
  await Promise.all(
    Array.from({ length: users }, async (_, u) => {
      const db = makeClient() // one client per "phone"
      const who = `Load test ${String(u + 1).padStart(2, '0')}`
      await pool(set, 3, async (photo, i) => {
        const t = Date.now()
        try {
          if ((await uploadPhoto(db, photo, who)) > 1) run.retried++
          run.times.push(Date.now() - t)
          if (++run.ok % 50 === 0) log(`  ${run.ok} / ${users * set.length} uploaded`)
        } catch (e) {
          run.failures.push(`${who} photo ${i + 1}: ${(e as Error).message}`)
        }
      })
    }),
  )
  run.seconds = (Date.now() - started) / 1000
  return run
}
