import { expect, TEAMS, test, unlock } from './fixtures'

test('scores: admin enters points and the public leaderboard updates live', async ({ page, browser }) => {
  const fan = await browser.newPage()
  await fan.goto('/scores')
  await expect(fan.getByRole('list', { name: 'Teams by total points' }).getByRole('listitem')).toHaveCount(5)

  await page.goto('/admin#scores')
  await unlock(page)
  const points = String(100 + Math.floor(Math.random() * 800))
  const box = page.getByLabel(`GK Trivia points for ${TEAMS[2]}`)
  await box.fill(points)
  await box.press('Enter')
  await expect(page.getByText('Saved')).toBeVisible()

  // The fan's page shows it without a reload.
  const row = fan.getByRole('row', { name: new RegExp(TEAMS[2]) })
  await expect(row).toContainText(points, { timeout: 25_000 })

  // Out-of-range points are refused in the browser and never saved.
  await box.fill('1000')
  await box.press('Enter')
  await expect(box).toHaveAttribute('aria-invalid', 'true')
  await expect(row).toContainText(points)
  await fan.close()
})
