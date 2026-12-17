import { expect, runTag, TEAMS, test, unlock } from './fixtures'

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
  const team = title.match(/Welcome to (.+)!/)?.[1]
  expect(team, `reveal title "${title}"`).toBeTruthy()

  // A guest's phone, separately: the public page shows the same team.
  const phone = await browser.newPage()
  await phone.goto('/teams')
  await phone.getByLabel('Find my team').fill(name)
  await expect(phone.getByRole('list', { name: 'Search results' })).toContainText(team!)
  await phone.close()
})

test('teams: admin renames a team and picks its leader; the public page shows both', async ({ page, browser }, info) => {
  const tag = runTag(info.project.name)
  const newName = `Night Fever ${tag}`
  const leaderName = `E2E Leader ${tag}`
  await page.goto('/admin#teams')
  await unlock(page)

  // A guest on team 5 to make leader.
  await page.getByLabel('One name per line (or comma separated). Duplicates are skipped.').fill(leaderName)
  await page.getByRole('button', { name: 'Add names' }).click()
  await expect(page.locator('p[role="status"]')).toContainText('Added 1 name')
  await page.getByLabel(`Team for ${leaderName}`).selectOption({ label: TEAMS[4] })
  await expect(page.locator('p[role="status"]')).toContainText(`moved to ${TEAMS[4]}`)

  const nameField = page.getByLabel('Name of team 5')
  try {
    await nameField.fill(newName)
    await nameField.press('Enter')
    await expect(page.locator('p[role="status"]')).toContainText(`Renamed to ${newName}`)
    await page.getByLabel('Leader', { exact: true }).nth(4).selectOption({ label: leaderName })
    await expect(page.locator('p[role="status"]')).toContainText(`${leaderName} is now leader of ${newName}`)

    const phone = await browser.newPage()
    await phone.goto('/teams')
    const card = phone.locator('article', { has: phone.getByRole('heading', { name: newName }) })
    await expect(card).toBeVisible()
    await expect(card.getByRole('listitem').first()).toContainText(leaderName)
    await expect(card.getByRole('listitem').first()).toContainText('Leader')
    await phone.close()
  } finally {
    // Put things back for the other tests.
    await page.getByLabel('Leader', { exact: true }).nth(4).selectOption({ index: 0 })
    await nameField.fill(TEAMS[4])
    await nameField.press('Enter')
    await expect(page.locator('p[role="status"]')).toContainText(`Renamed to ${TEAMS[4]}`)
  }
})
