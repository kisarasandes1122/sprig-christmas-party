import { purgeOrphanFiles, rpc, type Db } from './ops'

export type ResetResult = {
  wiped: { matches: number; photos: number; attendees: number }
  filesDeleted: number
  imported: number
  /** State afterwards, read through the public API. */
  after: { leaders: number; guests: number; guestsWithTeam: number; matches: number; photos: number; files: number }
  clean: boolean
}

/** Wipe event data (admin_reset_event), delete the photo files, re-import the roster, then check. */
export async function resetEvent(db: Db, pin: string, rosterNames: string[], log = (s: string) => console.log(s)): Promise<ResetResult> {
  const wiped = await rpc<ResetResult['wiped']>(db, 'admin_reset_event', { p_pin: pin, p_confirm: 'RESET EVENT DATA' })
  log(`Deleted ${wiped.attendees} guests, ${wiped.matches} matches, ${wiped.photos} photos.`)
  log('Deleting photo files…')
  let purge
  try {
    purge = await purgeOrphanFiles(db, pin, log)
  } finally {
    await rpc(db, 'admin_end_photo_purge', { p_pin: pin })
  }
  log(`Deleted ${purge.removed} files; ${purge.left} left in storage.`)
  const imported = rosterNames.length ? await rpc<number>(db, 'admin_import_attendees', { pin, names: rosterNames }) : 0
  if (rosterNames.length) log(`Imported ${imported} guests from the roster.`)

  const [a, p, m] = await Promise.all([
    db.from('attendees').select('name, team_id, is_leader'),
    db.from('photos').select('id', { count: 'exact', head: true }),
    db.from('matches').select('id', { count: 'exact', head: true }),
  ])
  const people = a.data ?? []
  const guests = people.filter((x) => !x.is_leader)
  const after = {
    leaders: people.length - guests.length,
    guests: guests.length,
    guestsWithTeam: guests.filter((g) => g.team_id != null).length,
    matches: m.count ?? -1,
    photos: p.count ?? -1,
    files: purge.left,
  }
  const clean = after.leaders === 5 && after.guestsWithTeam === 0 && after.matches === 0 && after.photos === 0 && after.files === 0
  return { wiped, filesDeleted: purge.removed, imported, after, clean }
}
