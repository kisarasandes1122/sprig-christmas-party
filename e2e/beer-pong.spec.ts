import type { Locator, Page } from '@playwright/test'
import { expect, LEADERS, test, unlock } from './fixtures'

/** The editor that's open in the admin list (it has the Save button). */
const openEditor = (page: Page) => page.locator('li').filter({ has: page.getByRole('button', { name: /^Save (result|corrected score)$/ }) })

/** Score the open match: the team earlier in LEADERS wins 10 to `loserCups`. Returns [winner, loser]. */
async function scoreOpenMatch(page: Page, loserCups: number): Promise<[string, string]> {
  const editor: Locator = openEditor(page)
  const labels = await editor.locator('output').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
  const sides = labels.map((l) => l.replace(/^Team (\w+) cups$/, '$1'))
  const winnerSide = LEADERS.indexOf(sides[0]) < LEADERS.indexOf(sides[1]) ? 0 : 1
  const [winner, loser] = [sides[winnerSide], sides[1 - winnerSide]]
  await editor.getByRole('button', { name: 'Won (10)' }).nth(winnerSide).click()
  for (let i = 0; i < loserCups; i++) await editor.getByRole('button', { name: `One cup more for Team ${loser}` }).click()
  await editor.getByRole('button', { name: 'Save result' }).click()
  await expect(page.locator('p[role="status"]')).toContainText('Saved:')
  return [winner, loser]
}

test('beer pong: schedule, results, standings, Final, champions', async ({ page, browser }) => {
  test.setTimeout(240_000)
  await page.goto('/admin#beer-pong')
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'Tournament setup' })).toBeVisible()

  // Fresh schedule (regenerate if an earlier run left one).
  const regenerate = page.getByRole('button', { name: 'Regenerate schedule…' })
  if (await regenerate.isVisible()) {
    await regenerate.click()
    await page.getByRole('button', { name: 'Delete results and regenerate' }).click()
    await expect(page.locator('p[role="status"]')).toContainText('New schedule created')
  } else {
    await page.getByRole('button', { name: 'Generate schedule' }).click()
    await expect(page.locator('p[role="status"]')).toContainText('Schedule ready')
  }
  await expect(page.getByRole('button', { name: 'Enter score' })).toHaveCount(10)

  // 10 group games: the team earlier in the leader list always wins,
  // so standings must come out Kaush 4 wins, Chris 3, Sajith 2, Lihini 1, Salmi 0.
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Enter score' }).first().click()
    await scoreOpenMatch(page, (i % 9) + 1)
  }
  await expect(page.getByText(/10 of 10 group games/)).toHaveCount(0)

  const fan = await browser.newPage()
  await fan.goto('/beer-pong')
  const rows = fan.locator('table tbody tr')
  await expect(rows).toHaveCount(5)
  for (const [i, leader] of LEADERS.entries()) {
    const cells = rows.nth(i).locator('td')
    await expect(cells.nth(1)).toContainText(`Team ${leader}`)
    await expect(cells.nth(3)).toHaveText(String(4 - i)) // wins
  }

  // Final: 1st v 2nd.
  await page.getByRole('button', { name: 'Generate Final' }).click()
  await expect(page.locator('p[role="status"]')).toContainText('The Final is set!')
  const finalSection = page.locator('section', { has: page.getByRole('heading', { name: 'Final', exact: true }) })
  await expect(finalSection).toContainText('Team Kaush')
  await expect(finalSection).toContainText('Team Chris')
  await finalSection.getByRole('button', { name: 'Enter score' }).click()
  const [champ] = await scoreOpenMatch(page, 7)
  expect(champ).toBe('Kaush')

  // The public page celebrates.
  const champions = fan.getByRole('dialog', { name: /CHAMPIONS/ })
  await expect(champions).toBeVisible({ timeout: 30_000 })
  await expect(champions).toContainText('Team Kaush')
  await fan.close()
})
