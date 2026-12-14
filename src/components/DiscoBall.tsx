import { useEffect, useRef } from 'react'

type DiscoBallProps = {
  /** Rendered diameter in CSS px. Use `className` for responsive sizing instead if preferred. */
  size?: number
  /** CSS width of the ball, e.g. a clamp(); defaults to `size` px. */
  width?: string
  className?: string
}

const ROWS = 14 // latitude bands
const COLS = 30 // longitude segments
const TILT = 0.32 // rad, tips the top toward the viewer
const SPEED = 0.35 // rad per second
const FPS = 24
/** Start spinning this long after page load, so the animation never competes with startup. */
const START_DELAY_MS = 1500

// Light from upper-left-front (y is up).
const LIGHT = norm([-0.55, 0.6, 0.6])
const HALF = norm([LIGHT[0], LIGHT[1], LIGHT[2] + 1])

type Vec = [number, number, number]
function norm(v: Vec): Vec {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

type Tile = { lat0: number; lat1: number; lon0: number; lon1: number; base: Vec; seed: number }

const SILVER: Vec = [201, 209, 219]
const WHITE: Vec = [244, 247, 251]
const BLUE: Vec = [30, 91, 255]
const STEEL: Vec = [150, 162, 180]

/** Deterministic pseudo-random so every load looks the same. */
function rand(i: number) {
  const x = Math.sin(i * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

function buildTiles(): Tile[] {
  const tiles: Tile[] = []
  for (let r = 0; r < ROWS; r++) {
    const lat0 = -Math.PI / 2 + (r * Math.PI) / ROWS
    const lat1 = lat0 + Math.PI / ROWS
    // Fewer tiles near the poles, like a real mirror ball.
    const cols = Math.max(6, Math.round(COLS * Math.cos((lat0 + lat1) / 2)))
    for (let c = 0; c < cols; c++) {
      const i = r * 100 + c
      const p = rand(i)
      const base = p < 0.14 ? BLUE : p < 0.45 ? WHITE : p < 0.85 ? SILVER : STEEL
      tiles.push({
        lat0,
        lat1,
        lon0: (c * 2 * Math.PI) / cols,
        lon1: ((c + 1) * 2 * Math.PI) / cols,
        base,
        seed: rand(i + 7),
      })
    }
  }
  return tiles
}

/** Point on the unit sphere after spin (around y) and tilt (around x). */
function project(lat: number, lon: number, spin: number): Vec {
  const cl = Math.cos(lat)
  const x = cl * Math.sin(lon + spin)
  const y = Math.sin(lat)
  const z = cl * Math.cos(lon + spin)
  return [x, y * Math.cos(TILT) - z * Math.sin(TILT), y * Math.sin(TILT) + z * Math.cos(TILT)]
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function draw(ctx: CanvasRenderingContext2D, d: number, tiles: Tile[], t: number) {
  const r = d / 2 - 2
  const spin = t * SPEED
  ctx.clearRect(0, 0, d, d)

  // Dark core so gaps between tiles read as grout.
  ctx.fillStyle = '#0B1F66'
  ctx.beginPath()
  ctx.arc(d / 2, d / 2, r, 0, Math.PI * 2)
  ctx.fill()

  for (const tile of tiles) {
    const latC = (tile.lat0 + tile.lat1) / 2
    const lonC = (tile.lon0 + tile.lon1) / 2
    const n = project(latC, lonC, spin)
    if (n[2] <= 0.02) continue // back face

    const diffuse = Math.max(0, dot(n, LIGHT))
    // Mirror tiles: sharp specular flash, plus a slow per-tile shimmer.
    const spec = Math.pow(Math.max(0, dot(n, HALF)), 60)
    const shimmer = 0.5 + 0.5 * Math.sin(t * 3 + tile.seed * 40)
    const shade = 0.38 + 0.62 * diffuse + 0.12 * shimmer * n[2]
    const flash = Math.min(1, spec * 1.6)
    const [cr, cg, cb] = tile.base.map((c) => Math.round(Math.min(255, c * shade + (255 - c * shade) * flash)))

    // Shrink corners toward the centre to leave grout lines.
    const inset = 0.13
    const la0 = tile.lat0 + (tile.lat1 - tile.lat0) * inset
    const la1 = tile.lat1 - (tile.lat1 - tile.lat0) * inset
    const lo0 = tile.lon0 + (tile.lon1 - tile.lon0) * inset
    const lo1 = tile.lon1 - (tile.lon1 - tile.lon0) * inset

    ctx.fillStyle = `rgb(${cr},${cg},${cb})`
    ctx.beginPath()
    const corners: [number, number][] = [
      [la0, lo0],
      [la0, lo1],
      [la1, lo1],
      [la1, lo0],
    ]
    corners.forEach(([la, lo], k) => {
      const p = project(la, lo, spin)
      const x = d / 2 + p[0] * r
      const y = d / 2 - p[1] * r
      if (k === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
    ctx.fill()
  }

  // Soft spherical shading and highlight over the tiles.
  const g = ctx.createRadialGradient(d * 0.36, d * 0.3, d * 0.02, d / 2, d / 2, r)
  g.addColorStop(0, 'rgba(255,255,255,0.45)')
  g.addColorStop(0.35, 'rgba(255,255,255,0)')
  g.addColorStop(0.85, 'rgba(11,31,102,0.15)')
  g.addColorStop(1, 'rgba(11,31,102,0.55)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(d / 2, d / 2, r, 0, Math.PI * 2)
  ctx.fill()

  ctx.lineWidth = 3
  ctx.strokeStyle = '#0B1F66'
  ctx.stroke()
}

/**
 * Rotating mirror-tile disco ball drawn on a canvas (no libraries).
 * Pauses when off-screen or the tab is hidden; draws a single still frame
 * under prefers-reduced-motion.
 */
export function DiscoBall({ size = 220, width, className = '' }: DiscoBallProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const tiles = buildTiles()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0
    let visible = true
    let last = 0
    let cssSize = 0
    let ready = false
    let startTimer = 0

    const resize = () => {
      const next = canvas.clientWidth || size
      if (next === cssSize) return // ResizeObserver also fires once on observe
      cssSize = next
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(cssSize * dpr)
      canvas.height = Math.round(cssSize * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw(ctx, cssSize, tiles, performance.now() / 1000)
    }

    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop)
      if (ms - last < 1000 / FPS) return
      last = ms
      draw(ctx, cssSize, tiles, ms / 1000)
    }

    const sync = () => {
      cancelAnimationFrame(raf)
      if (ready && visible && !reduce.matches && !document.hidden) raf = requestAnimationFrame(loop)
    }

    const begin = () => {
      startTimer = window.setTimeout(() => {
        ready = true
        sync()
      }, START_DELAY_MS)
    }
    if (document.readyState === 'complete') begin()
    else window.addEventListener('load', begin, { once: true })

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      sync()
    })
    io.observe(canvas)
    reduce.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    sync()

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(startTimer)
      window.removeEventListener('load', begin)
      ro.disconnect()
      io.disconnect()
      reduce.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [size])

  return (
    <div className={className} style={{ width: width ?? `${size}px`, maxWidth: '100%' }} aria-hidden="true">
      <div className="mx-auto h-8 w-[2px] bg-navy sm:h-12" />
      {/* Fixed box size: no layout shift while the canvas initialises. */}
      <canvas
        ref={canvasRef}
        className="mx-auto block aspect-square"
        style={{ width: '100%' }}
        width={size}
        height={size}
      />
    </div>
  )
}
