/**
 * Wipe all test data and load the real roster, ready for the day.
 *
 *   npm run reset:event                    # asks for the PIN, then to type RESET
 *   npm run reset:event -- other.csv       # a different roster file
 *   npm run reset:event -- --no-roster     # wipe only
 *
 * Deletes: every match and result, every photo (rows AND files in storage),
 * every guest who isn't a team leader. Keeps: the 5 teams, their leaders
 * (back on their own team), and the admin PIN. Then imports roster.csv.
 *
 * Safe by design: the database refuses without the admin PIN and the exact
 * phrase, and photo files can only be deleted during the 15-minute window the
 * reset opens, and only once no photo uses them. Can't be undone: export first
 * (npm run export) if anything is worth keeping.
 */
import { readFile } from 'node:fs/promises'
import { anonClient, getAdminPin } from './lib/env'
import { confirmPhrase, listStorage, mb, rpc } from './lib/ops'
import { resetEvent } from './lib/reset'
import { parseRoster } from './lib/roster'

const args = process.argv.slice(2)
const rosterFile = args.find((a) => !a.startsWith('--')) ?? 'roster.csv'
const withRoster = !args.includes('--no-roster')

async function main() {
  const db = anonClient()
  const names = withRoster ? parseRoster(await readFile(rosterFile, 'utf8')) : []
  if (withRoster && names.length === 0) throw new Error(`No names found in ${rosterFile}. Use --no-roster to wipe only.`)

  const pin = await getAdminPin()
  if (!(await rpc<boolean>(db, 'verify_admin_pin', { pin }))) throw new Error('That PIN is wrong. Nothing was changed.')

  const [{ count: people }, { count: matches }, allPhotos] = await Promise.all([
    db.from('attendees').select('*', { count: 'exact', head: true }).eq('is_leader', false),
    db.from('matches').select('*', { count: 'exact', head: true }),
    rpc<unknown[]>(db, 'admin_list_photos', { p_pin: pin }), // includes hidden ones
  ])
  const files = await listStorage(db, pin)
  console.log(`\nProject: ${process.env.VITE_SUPABASE_URL}`)
  console.log(`About to delete: ${people} guests (leaders stay), ${matches} matches, ${allPhotos.length} photos, ${files.length} files (${mb(files.reduce((s, f) => s + f.bytes, 0))}).`)
  if (withRoster) console.log(`Then import ${names.length} names from ${rosterFile}.`)
  if (!(await confirmPhrase('This cannot be undone.', 'RESET'))) {
    console.log('Cancelled. Nothing was changed.')
    return
  }

  const r = await resetEvent(db, pin, names)
  const { after } = r
  console.log(`\nNow: ${after.guests} guests waiting for a team, ${after.leaders} leaders, ${after.matches} matches, ${after.photos} photos, ${after.files} files.`)
  if (!r.clean) {
    console.error('Something is left over. Run this again, or check the Supabase dashboard.')
    process.exit(1)
  }
  console.log('Clean. Ready for the party. 🪩')
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
