import { expect, runTag, test, unlock } from './fixtures'

test('teams: kiosk rejects a wrong PIN', async ({ page }) => {
  await page.goto('/teams?mode=kiosk')
  await unlock(page, 'definitely-not-the-pin')
  await expect(page.getByRole('alert')).toContainText("That PIN didn't work")
  await expect(page.getByText('Find your name')).toHaveCount(0)
})

test('teams: unlock kiosk, add a walk-in, spin, and /teams agrees', async ({ page, browser }, info) => {
  const name = `E2E Walkin ${runTag(info.project.name)}`
  await page.goto('/teams?mode=kiosk')
  await unlock(page)
  await expect(page.getByText('Find your name')).toBeVisible()

  await page.getByRole('button', { name: "I'm not on the list" }).click()
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Add me and spin' }).click()
  await expect(page.getByText(`Hi, ${name}!`)).toBeVisible()
  await page.getByRole('button', { name: 'Spin', exact: true }).click()

  const reveal = page.getByRole('dialog')
  await expect(reveal).toContainText(`${name}, you're in!`, { timeout: 30_000 })
  const title = (await reveal.getByRole('heading').first().textContent()) ?? ''
  const leader = title.match(/Welcome to Team (\w+)!/)?.[1]
  expect(leader, `reveal title "${title}"`).toBeTruthy()

  // A guest's phone, separately: the public page shows the same team.
  const phone = await browser.newPage()
  await phone.goto('/teams')
  await phone.getByLabel('Find my team').fill(name)
  await expect(phone.getByRole('list', { name: 'Search results' })).toContainText(`Team ${leader}`)
  await phone.close()
})
