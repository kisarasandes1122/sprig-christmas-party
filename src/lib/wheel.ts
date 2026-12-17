/**
 * Wheel geometry. The server picks the team; this only works out how far to
 * turn the wheel so that team's slice ends up under the fixed top pointer.
 *
 * Convention: slice i is centred at i * (360 / n) degrees, clockwise from the
 * top, in wheel coordinates. Rotating the wheel clockwise by R degrees puts
 * wheel angle a at screen angle a + R. The pointer sits at screen angle 0.
 */

export const norm = (deg: number) => ((deg % 360) + 360) % 360

export const sliceDeg = (n: number) => 360 / n

/** Index of the slice under the pointer for a wheel rotation (degrees). */
export function sliceUnderPointer(rotation: number, n: number): number {
  return Math.round(norm(-rotation) / sliceDeg(n)) % n
}

/**
 * Final rotation that lands slice `index` under the pointer.
 * @param current   rotation now (degrees, any size)
 * @param offset01  where inside the slice to stop, -1..1 (0 = centre). Kept
 *                  clear of the edges so the result is never visually ambiguous.
 * @param spins     whole extra turns for drama
 */
export function landingRotation(current: number, index: number, n: number, offset01: number, spins: number): number {
  const s = sliceDeg(n)
  const margin = Math.min(6, s * 0.15)
  const offset = Math.max(-1, Math.min(1, offset01)) * (s / 2 - margin)
  const wanted = norm(-(index * s + offset)) // rotation (mod 360) that puts this point at the top
  const delta = norm(wanted - current)
  return current + spins * 360 + delta
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

/** Spin length: 4 to 6 s, as per the brief. */
export function spinDurationMs(rand = Math.random()) {
  return 4000 + rand * 2000
}

/**
 * Team name on a wedge: up to two lines (split at the most even word break),
 * with the font shrunk so the longest line fits the ~60-unit wide wedge.
 */
export function wheelLabel(name: string): { lines: string[]; size: number } {
  const words = name.trim().split(/\s+/)
  let lines = [name.trim()]
  if (words.length > 1 && name.length > 9) {
    let best = 1
    for (let i = 1; i < words.length; i++) {
      const diff = (w: number) => Math.abs(words.slice(0, w).join(' ').length - words.slice(w).join(' ').length)
      if (diff(i) < diff(best)) best = i
    }
    lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')]
  }
  const longest = Math.max(...lines.map((l) => l.length))
  return { lines, size: Math.max(6.5, Math.min(17, 105 / longest)) }
}
