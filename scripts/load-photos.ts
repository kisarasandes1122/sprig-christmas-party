/**
 * Load test: N people each upload M photos, all at the same moment, exactly
 * like the site does (3 uploads at a time per phone, retries with backoff).
 *
 *   npm run load:photos                          # 30 people x 10 photos
 *   npm run load:photos -- --users 5 --photos 2  # smaller
 *
 * Photos are realistic-size test JPEGs (~400 KB + thumbnail) named
 * "Load test 01".."30". Fails if any photo doesn't make it. Afterwards it
 * reports the photo count and storage used. Clean up with npm run reset:event.
 */
import { anonClient, getAdminPin } from './lib/env'
import { makePhotoSet, mb, percentile, rpc, simulateUploads } from './lib/ops'

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > -1 ? Number(process.argv[i + 1]) : def
}
const USERS = arg('users', 30)
const PER_USER = arg('photos', 10)

async function main() {
  const pin = await getAdminPin()
  const admin = anonClient()
  if (!(await rpc<boolean>(admin, 'verify_admin_pin', { pin }))) throw new Error('That PIN is wrong.')
  const before = await rpc<{ objects: number; bytes: number }[]>(admin, 'admin_storage_usage', { p_pin: pin })

  console.log(`Making ${PER_USER} test photos…`)
  const set = makePhotoSet(PER_USER, 100)
  const avg = set.reduce((s, p) => s + p.full.length + p.thumb.length, 0) / set.length
  console.log(`Each photo ≈ ${(avg / 1024).toFixed(0)} KB (full + thumbnail).`)

  console.log(`${USERS} people uploading ${PER_USER} photos each, all at once…`)
  const run = await simulateUploads(anonClient, USERS, set)
  const { times, failures, retried } = run
  const secs = run.seconds

  const after = await rpc<{ objects: number; bytes: number }[]>(admin, 'admin_storage_usage', { p_pin: pin })
  const { count } = await admin.from('photos').select('id', { count: 'exact', head: true })
  const added = Number(after[0].bytes) - Number(before[0].bytes)

  console.log(`\nUploaded ${times.length} / ${USERS * PER_USER} photos in ${secs.toFixed(1)} s (${retried} needed a retry).`)
  console.log(`Per photo: median ${(percentile(times, 50) / 1000).toFixed(1)} s, 95th percentile ${(percentile(times, 95) / 1000).toFixed(1)} s.`)
  console.log(`Storage: +${mb(added)} this run; now ${mb(Number(after[0].bytes))} in ${after[0].objects} files of the 1 GB free plan. Photos on the wall: ${count}.`)
  console.log(`At this size, 300 photos ≈ ${mb(avg * 300)}.`)
  if (failures.length) {
    console.error(`\nFAIL  ${failures.length} photo(s) didn't upload:\n  ${failures.slice(0, 20).join('\n  ')}`)
    process.exit(1)
  }
  console.log('PASS  no failures')
}

main().catch((err) => {
  console.error((err as Error).message)
  process.exit(1)
})
