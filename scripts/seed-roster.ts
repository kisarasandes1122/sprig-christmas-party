/**
 * Import attendees from a roster file (one name per line) via the
 * PIN-protected admin_import_attendees() function. Duplicates (case-
 * insensitive) and blank lines are skipped by the database.
 *
 *   npm run seed:roster                # reads ./roster.csv
 *   npm run seed:roster -- other.csv   # reads another file
 *
 * Uses only the public anon key; the admin PIN authorises the write.
 */
import { readFile } from 'node:fs/promises'
import { anonClient, getAdminPin } from './lib/env'

export function parseRoster(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^"(.*)"$/, '$1').trim()) // one name per line; optional quotes
    .filter((name, i) => name.length > 0 && !(i === 0 && name.toLowerCase() === 'name')) // optional header
}

async function main() {
  const file = process.argv[2] ?? 'roster.csv'
  const names = parseRoster(await readFile(file, 'utf8'))
  if (names.length === 0) {
    console.log(`No names found in ${file}.`)
    return
  }

  console.log(`Read ${names.length} name(s) from ${file}.`)
  const pin = await getAdminPin()
  const supabase = anonClient()

  const { data, error } = await supabase.rpc('admin_import_attendees', { pin, names })
  if (error) {
    console.error(`Import failed: ${error.message}`)
    process.exit(1)
  }
  console.log(`Added ${data} new attendee(s); ${names.length - (data ?? 0)} skipped as duplicates or invalid.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
