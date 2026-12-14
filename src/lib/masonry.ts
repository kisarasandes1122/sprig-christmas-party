/**
 * Masonry layout with sticky columns. Each photo goes into the currently
 * shortest column and then stays there: new arrivals are added to the top,
 * older pages to the bottom, and nothing already on screen jumps around.
 * A full relayout only happens when the number of columns changes.
 *
 * Heights are in "column widths" (1 / aspect ratio), so no DOM measuring.
 */

export type Placeable = { id: string; aspect: number }

export type Layout = {
  cols: number
  columns: string[][]
  heights: number[]
  colOf: Record<string, number>
}

/** Vertical gap between tiles, in column widths (about 8 px at 140 px wide). */
const GAP = 0.06

const tileHeight = (aspect: number) => 1 / Math.min(4, Math.max(0.25, aspect || 4 / 3)) + GAP

export function emptyLayout(cols: number): Layout {
  const n = Math.max(1, Math.floor(cols))
  return { cols: n, columns: Array.from({ length: n }, () => []), heights: new Array(n).fill(0), colOf: {} }
}

function shortest(heights: number[]): number {
  let best = 0
  for (let i = 1; i < heights.length; i++) if (heights[i] < heights[best] - 1e-9) best = i
  return best
}

/**
 * Add photos. `items` is newest first, like the feed. 'bottom' appends an
 * older page; 'top' puts newer arrivals above everything (newest at the very top).
 * Already placed ids are ignored.
 */
export function place(layout: Layout, items: Placeable[], where: 'top' | 'bottom'): Layout {
  const fresh = items.filter((p) => !(p.id in layout.colOf))
  if (!fresh.length) return layout
  const columns = layout.columns.map((c) => [...c])
  const heights = [...layout.heights]
  const colOf = { ...layout.colOf }
  const ordered = where === 'top' ? [...fresh].reverse() : fresh
  for (const p of ordered) {
    const i = shortest(heights)
    if (where === 'top') columns[i].unshift(p.id)
    else columns[i].push(p.id)
    heights[i] += tileHeight(p.aspect)
    colOf[p.id] = i
  }
  return { cols: layout.cols, columns, heights, colOf }
}

export function remove(layout: Layout, id: string, aspect: number): Layout {
  const i = layout.colOf[id]
  if (i === undefined) return layout
  const columns = layout.columns.map((c, j) => (j === i ? c.filter((x) => x !== id) : c))
  const heights = layout.heights.map((h, j) => (j === i ? Math.max(0, h - tileHeight(aspect)) : h))
  const colOf = { ...layout.colOf }
  delete colOf[id]
  return { cols: layout.cols, columns, heights, colOf }
}

/** Fresh layout for a new column count; items newest first. */
export function relayout(cols: number, items: Placeable[]): Layout {
  return place(emptyLayout(cols), items, 'bottom')
}

/** Columns for a gallery width in CSS px (2 on phones, up to 5 on a projector). */
export function columnsFor(width: number): number {
  if (width >= 1280) return 5
  if (width >= 960) return 4
  if (width >= 640) return 3
  return 2
}
