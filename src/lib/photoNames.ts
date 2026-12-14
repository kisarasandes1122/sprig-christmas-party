import type { Photo } from './database.types'

/** Download name: sprig-xmas_2026-12-18_14-41_Amaya_ab12cd34.jpg (party time zone). */
export function photoFileName(p: Pick<Photo, 'id' | 'created_at' | 'uploader_name'>): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(p.created_at))
  const v = (t: string) => parts.find((x) => x.type === t)?.value ?? '00'
  const who = (p.uploader_name ?? '').normalize('NFKD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
  return ['sprig-xmas', `${v('year')}-${v('month')}-${v('day')}`, `${v('hour')}-${v('minute')}`, who, p.id.slice(0, 8)].filter(Boolean).join('_') + '.jpg'
}
