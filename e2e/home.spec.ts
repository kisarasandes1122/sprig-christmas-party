import { expect, test } from './fixtures'

test('home: loads, countdown, map and Google Maps link', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Let's Get Groovy This Christmas/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Groovy/i)

  // Before the party: ticking tiles. On the day / after: a message instead.
  await expect(page.getByText(/The countdown is on|The party is ON|Thanks for grooving/)).toBeVisible()
  if (await page.getByText('The countdown is on').isVisible()) {
    await expect(page.getByText(/\d+ days, \d+ hours and \d+ minutes until the party/)).toBeAttached()
  }

  const maps = page.getByRole('link', { name: /Open in Google Maps/ })
  await maps.scrollIntoViewIfNeeded()
  await expect(maps).toHaveAttribute('href', /google/)
  await expect(page.getByRole('link', { name: /Get directions/ })).toHaveAttribute('href', /google\.com\/maps\/dir/)
  // The map iframe mounts once it scrolls into view.
  await expect(page.locator('iframe[title^="Map showing"]')).toHaveAttribute('src', /maps\.google\.com/)
})

test('unknown page shows the themed 404', async ({ page }) => {
  await page.goto('/no-such-page')
  await expect(page.getByRole('heading', { name: 'Lost the beat?' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to the party' }).click()
  await expect(page).toHaveURL(/\/$/)
})
