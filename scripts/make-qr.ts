/**
 * Print-ready QR codes and posters.
 *
 *   npm run qr -- https://your-site.netlify.app
 *   (or set SITE_URL / VITE_SITE_URL)
 *
 * Writes to print/:
 *   qr/<page>.svg  vector, for any size of print
 *   qr/<page>.png  1600 px, for docs and slides
 *   posters/<page>-A4.pdf, <page>-A5.pdf   disco-themed posters
 * for the home page, /teams and /photos. Every PNG is decoded again and
 * checked against its URL before the posters are made.
 *
 * Needs Playwright's Chromium once: npx playwright install chromium
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import QRCode from 'qrcode'

const base = (process.argv[2] ?? process.env.SITE_URL ?? process.env.VITE_SITE_URL ?? '').replace(/\/+$/, '')
if (!/^https?:\/\/[^/]+/.test(base)) {
  console.error('Give the live site address, e.g.  npm run qr -- https://sprig-xmas.netlify.app')
  process.exit(1)
}
if (base.startsWith('http://') && !/localhost|127\.0\.0\.1|192\.168\./.test(base)) console.warn('Warning: http:// (not https://). Phones may warn.')

const OUT = resolve('print')
const QR_OPTS = { errorCorrectionLevel: 'Q' as const, margin: 2, color: { dark: '#0B1F66', light: '#FFFFFF' } }

const pages = [
  {
    key: 'photos',
    path: '/photos',
    headline: 'Scan to add your photos <span class="emoji">🪩</span>',
    size: '17mm',
    steps: [
      ['1', 'Scan with your phone camera'],
      ['2', 'Snap or pick your best shots'],
      ['3', 'Watch them hit the big screen'],
    ],
  },
  {
    key: 'teams',
    path: '/teams',
    headline: 'Scan to find your team <span class="emoji">🕺</span>',
    size: '17mm',
    steps: [
      ['1', 'Scan with your phone camera'],
      ['2', 'Search for your name'],
      ['3', 'Find your teammates'],
    ],
  },
  {
    key: 'home',
    path: '/',
    headline: 'Party time, place &amp; dress code <span class="emoji">✨</span>',
    size: '14.5mm',
    steps: [
      ['1', 'Scan with your phone camera'],
      ['2', 'Add it to your calendar'],
      ['3', 'Get directions to Tilapiya'],
    ],
  },
]

/** Mirror ball: tiles inside a circle, silver to blue, with a highlight. */
function discoBall(): string {
  const tiles: string[] = []
  const n = 12
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const shade = 150 + Math.round(90 * Math.sin((r * 7 + c * 13) % 11)) // deterministic shimmer
      const blue = (r + c) % 5 === 0
      const fill = blue ? '#1e5bff' : `rgb(${shade - 20},${shade - 8},${Math.min(255, shade + 20)})`
      tiles.push(`<rect x="${c * 100 / n}" y="${r * 100 / n}" width="${100 / n - 0.8}" height="${100 / n - 0.8}" fill="${fill}"/>`)
    }
  }
  return `<svg class="ball" viewBox="0 0 100 100" aria-hidden="true">
    <defs><clipPath id="ball"><circle cx="50" cy="50" r="48"/></clipPath>
    <radialGradient id="shine" cx="35%" cy="30%" r="45%"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <g clip-path="url(#ball)"><rect width="100" height="100" fill="#0b1f66"/>${tiles.join('')}<circle cx="50" cy="50" r="48" fill="url(#shine)"/></g>
    <circle cx="50" cy="50" r="48" fill="none" stroke="#0b1f66" stroke-width="2.5"/>
  </svg>`
}

async function main() {
  await mkdir(join(OUT, 'qr'), { recursive: true })
  await mkdir(join(OUT, 'posters'), { recursive: true })
  const template = await readFile('scripts/poster/poster.html', 'utf8')
  const fonts = pathToFileURL(resolve('public/fonts')).href

  // QR files + self-check --------------------------------------------------------
  const made: { key: string; url: string; svg: string; headline: string; size: string; steps: string[][] }[] = []
  for (const p of pages) {
    const url = base + p.path
    const svg = await QRCode.toString(url, { ...QR_OPTS, type: 'svg' })
    await writeFile(join(OUT, 'qr', `${p.key}.svg`), svg)
    const pngFile = join(OUT, 'qr', `${p.key}.png`)
    await QRCode.toFile(pngFile, url, { ...QR_OPTS, width: 1600 })
    const png = PNG.sync.read(await readFile(pngFile))
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
    if (decoded !== url) throw new Error(`QR self-check failed for ${p.key}: read "${decoded}", expected "${url}"`)
    console.log(`QR  ${p.key.padEnd(6)} -> ${url}  (decoded OK)`)
    made.push({ key: p.key, url, svg, headline: p.headline, size: p.size, steps: p.steps })
  }

  // Posters ------------------------------------------------------------------------
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    for (const m of made) {
      const html = template
        .replaceAll('{{FONTS}}', fonts)
        .replaceAll('{{HEADLINE}}', m.headline)
        .replace('{{HEADLINE_SIZE}}', m.size)
        .replace('{{QR}}', m.svg)
        .replace('{{URL_TEXT}}', m.url.replace(/^https?:\/\//, ''))
        .replace('{{BALL}}', discoBall())
        .replace('{{STEPS}}', m.steps.map(([n, t]) => `<div class="step"><b>${n}</b>${t}</div>`).join(''))
      const htmlFile = join(OUT, 'posters', `${m.key}.html`)
      await writeFile(htmlFile, html)
      await page.goto(pathToFileURL(htmlFile).href)
      await page.evaluate(() => document.fonts.ready)
      await page.pdf({ path: join(OUT, 'posters', `${m.key}-A4.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true })
      // A5 is A4 scaled by 1/sqrt(2): same design, half the paper.
      await page.pdf({ path: join(OUT, 'posters', `${m.key}-A5.pdf`), format: 'A5', printBackground: true, scale: Math.SQRT1_2 })
      await page.setViewportSize({ width: 794, height: 1123 })
      await page.screenshot({ path: join(OUT, 'posters', `${m.key}-preview.png`) })
      console.log(`Poster ${m.key}: A4 + A5 PDF`)
    }
  } finally {
    await browser.close()
  }
  console.log(`\nDone: ${OUT}\nPrint at 100% / "actual size". Test-scan each poster with a phone before printing many.`)
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
