/**
 * Renders scripts/og/og.html to public/og-image.jpg (1200x630) with a local
 * headless Chrome or Edge. Run: npm run og   (set CHROME_PATH to override)
 */
import { execFileSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean) as string[]

const browser = candidates.find((p) => existsSync(p))
if (!browser) {
  console.error('No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser.')
  process.exit(1)
}

const src = pathToFileURL(resolve('scripts/og/og.html')).href
const out = resolve('public/og-image.jpg')

execFileSync(browser, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--window-size=1200,630',
  '--virtual-time-budget=3000', // let fonts load and the canvas draw
  `--screenshot=${out}`,
  src,
])

console.log(`Wrote ${out} (${Math.round(statSync(out).size / 1024)} KB)`)
