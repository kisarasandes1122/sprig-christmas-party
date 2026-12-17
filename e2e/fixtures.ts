import { test as base, expect, type Page } from '@playwright/test'
import jpeg from 'jpeg-js'

export const ADMIN_PIN = process.env.E2E_ADMIN_PIN ?? (process.env.E2E_BASE_URL ? '' : 'test-pin-1977')
if (!ADMIN_PIN) throw new Error('Set E2E_ADMIN_PIN when testing a deployed site.')

/** Team names in team order (seed.sql). Tests that rename a team put the name back. */
export const TEAMS = ['Disco Infernos', 'Funky Flares', 'Golden Grooves', 'Teal Fever', 'Silver Sequins']

/**
 * Every test fails on an uncaught page error or a Content Security Policy
 * violation, so the production headers are tested on every page we visit.
 */
export const test = base.extend<{ guard: void }>({
  guard: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(`page error: ${e.message}`))
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          const w = window as unknown as { __csp?: string[] }
          ;(w.__csp ??= []).push(`${e.violatedDirective} blocked ${e.blockedURI}`)
        })
      })
      await use()
      for (const p of page.context().pages()) {
        const csp = await p.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []).catch(() => [])
        errors.push(...csp.map((c) => `CSP: ${c}`))
      }
      expect(errors, 'no page errors or CSP violations').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** Enter the admin PIN on a PinGate. */
export async function unlock(page: Page, pin = ADMIN_PIN) {
  await page.getByLabel('Admin PIN').fill(pin)
  await page.getByRole('button', { name: 'Unlock' }).click()
}

/** A small, distinct, valid JPEG (solid colour + label stripes). */
export function testJpeg(i: number, width = 900, height = 1200): Buffer {
  const data = Buffer.alloc(width * height * 4)
  const hue = [[30, 91, 255], [214, 36, 127], [217, 154, 0], [14, 159, 154], [127, 140, 158]][i % 5]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      const stripe = Math.floor(y / 60) % 2 === 0 && x < width * ((i % 5) + 1) / 6
      data[o] = stripe ? 255 : hue[0]
      data[o + 1] = stripe ? 255 : hue[1]
      data[o + 2] = stripe ? 255 : hue[2]
      data[o + 3] = 255
    }
  }
  return jpeg.encode({ data, width, height }, 85).data
}

/** Unique per run and per device, so tests on a shared backend don't collide. */
export const runTag = (project: string) => `${project.replace(/[^a-z0-9]/gi, '').slice(0, 8)}${Date.now().toString(36).slice(-5)}`
