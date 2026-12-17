import type { Page } from '@playwright/test'
import { expect, runTag, test, unlock } from './fixtures'

/** Admin: add a guest and put them on a team (that checks them in). */
async function addCheckedIn(admin: Page, name: string) {
  await admin.getByLabel('One name per line (or comma separated). Duplicates are skipped.').fill(name)
  await admin.getByRole('button', { name: 'Add names' }).click()
  await expect(admin.locator('p[role="status"]')).toContainText('Added 1 name')
  await admin.getByLabel(`Team for ${name}`).selectOption({ index: 1 })
  await expect(admin.locator('p[role="status"]')).toContainText(`${name} moved to`)
}

/** A guest's phone: pick your own name, then vote. */
async function voteAs(page: Page, me: string, men: string, women?: string) {
  await page.goto('/vote')
  const notMe = page.getByRole('button', { name: 'Not you?' })
  if (await notMe.isVisible().catch(() => false)) await notMe.click()
  await page.getByLabel('Your name').fill(me)
  await page.getByRole('button', { name: `I'm ${me}` }).click()
  await page.getByRole('list', { name: 'Best outfit: Men nominees' }).getByRole('button', { name: men }).click()
  await expect(page.getByRole('status').first()).toContainText(men === me ? 'Voted for yourself' : `Voted for ${men}`)
  if (women) {
    await page.getByRole('list', { name: 'Best outfit: Women nominees' }).getByRole('button', { name: women }).click()
    await expect(page.getByRole('list', { name: 'Best outfit: Women nominees' }).getByRole('button', { name: women })).toHaveAttribute('aria-pressed', 'true')
  }
}

test('vote: tag guests, open, vote (self-vote too), admin sees who voted for whom, reveal', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  const tag = runTag(info.project.name)
  const him = `E2E Him ${tag}`
  const her = `E2E Her ${tag}`

  await page.goto('/admin#teams')
  await unlock(page)
  await addCheckedIn(page, him)
  await addCheckedIn(page, her)

  await page.goto('/admin#voting')
  await page.getByRole('group', { name: `Category for ${him}` }).getByRole('button', { name: 'Men', exact: true }).click()
  await expect(page.getByRole('group', { name: `Category for ${him}` }).getByRole('button', { name: 'Men', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('group', { name: `Category for ${her}` }).getByRole('button', { name: 'Women', exact: true }).click()
  await expect(page.getByRole('group', { name: `Category for ${her}` }).getByRole('button', { name: 'Women', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('group', { name: 'Voting status' }).getByRole('button', { name: 'Open' }).click()
  await expect(page.getByText('Guests can vote and change their votes.')).toBeVisible()

  // Two phones.
  const phone1 = await browser.newPage()
  await voteAs(phone1, him, him, her) // votes for himself
  const phone2 = await browser.newPage()
  await voteAs(phone2, her, him)

  // Winners stay hidden while voting is open.
  await phone2.reload()
  await expect(phone2.getByRole('heading', { name: 'Best outfit: Men' })).toBeVisible()
  await expect(phone2.getByRole('heading', { name: 'BEST OUTFIT', exact: true })).toHaveCount(0)

  // Admin sees who voted for whom.
  await page.getByRole('button', { name: 'Refresh' }).click()
  const table = page.locator('table', { has: page.getByRole('columnheader', { name: 'Voted for' }) })
  // Rows read "voter, category, voted for".
  const row = (voter: string, category: string, nominee: string) =>
    table.locator('tr', { hasText: new RegExp(`^${voter}\\s*${category}\\s*${nominee}`) })
  await expect(row(him, 'Men', him)).toContainText('Self')
  await expect(row(him, 'Women', her)).toHaveCount(1)
  await expect(row(her, 'Men', him)).toHaveCount(1)

  // Reveal: the phone shows the winners.
  await page.getByRole('group', { name: 'Voting status' }).getByRole('button', { name: 'Reveal winners' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Reveal winners' }).click()
  await expect(page.locator('p[role="status"]')).toContainText('Winners revealed')
  await phone1.reload()
  const winners = phone1.getByRole('region', { name: 'BEST OUTFIT', exact: true })
  await expect(winners).toContainText(him, { timeout: 20_000 })
  await expect(winners).toContainText(her)
  await phone1.close()
  await phone2.close()
})
