import { expect, runTag, test, testJpeg, unlock } from './fixtures'

test('photos: upload 5, gallery, lightbox, admin hide removes it for the public', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  const who = `E2E ${runTag(info.project.name)}`
  await page.goto('/photos')
  await expect(page.getByRole('heading', { name: /Photo Dump/i })).toBeVisible()

  await page.getByRole('button', { name: /Add photos/ }).click()
  await page.getByLabel(/Your name/).fill(who)
  await page.getByTestId('photo-gallery').setInputFiles(
    Array.from({ length: 5 }, (_, i) => ({ name: `e2e-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: testJpeg(i) })),
  )
  await expect(page.getByText(/Added to the dump!/)).toBeVisible({ timeout: 120_000 })

  const mine = page.getByRole('button', { name: new RegExp(`^Open photo by ${who}`) })
  await expect(mine).toHaveCount(5)

  // Lightbox: opens, moves with the arrow key, closes with Escape.
  await mine.first().click()
  const viewer = page.getByRole('dialog', { name: 'Photo viewer' })
  await expect(viewer).toBeVisible()
  await expect(viewer).toContainText(who)
  const counter = viewer.getByText(/^\d+ \/ \d+$/) // "3 / 45" (not the "Loading full size…" status)
  const before = await counter.textContent()
  await page.keyboard.press('ArrowRight')
  await expect(counter).not.toHaveText(before ?? '')
  await expect(viewer.getByRole('button', { name: 'Download' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  // Admin hides one in another browser; the open public page drops it.
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await admin.goto('/admin#photos')
  await unlock(admin)
  const card = admin.locator('li', { hasText: who }).first()
  await card.getByRole('button', { name: 'Hide' }).click()
  await expect(admin.getByRole('status').first()).toContainText('Hidden')
  await expect(mine).toHaveCount(4, { timeout: 30_000 })

  // And it stays gone after a reload.
  await page.reload()
  await expect(page.getByRole('button', { name: new RegExp(`^Open photo by ${who}`) })).toHaveCount(4)
  await adminContext.close()
})

test('photos: an iPhone HEIC converts to an upright JPEG under the production CSP', async ({ page }, info) => {
  test.setTimeout(150_000)
  const who = `HEIC ${runTag(info.project.name)}`
  await page.goto('/photos')
  await page.getByRole('button', { name: /Add photos/ }).click()
  await page.getByLabel(/Your name/).fill(who)
  await page.getByTestId('photo-gallery').setInputFiles('e2e/assets/portrait.heic')
  await expect(page.getByText(/Added to the dump!/)).toBeVisible({ timeout: 120_000 })

  // The stored full image is a JPEG, portrait, with the red band at the top.
  const tile = page.getByRole('button', { name: new RegExp(`^Open photo by ${who}`) })
  await expect(tile).toHaveCount(1)
  const src = await tile.locator('img').getAttribute('src')
  const check = await page.evaluate(async (thumb) => {
    const full = thumb!.replace('/thumbs/', '/originals/')
    const blob = await (await fetch(full)).blob()
    const bmp = await createImageBitmap(blob)
    const c = document.createElement('canvas')
    c.width = bmp.width
    c.height = bmp.height
    const ctx = c.getContext('2d')!
    ctx.drawImage(bmp, 0, 0)
    const top = ctx.getImageData(bmp.width / 2, 10, 1, 1).data
    return { type: blob.type, w: bmp.width, h: bmp.height, topRed: top[0] > 180 && top[1] < 90 }
  }, src)
  expect(check.type).toBe('image/jpeg')
  expect(check.h).toBeGreaterThan(check.w)
  expect(check.topRed).toBe(true)
})
