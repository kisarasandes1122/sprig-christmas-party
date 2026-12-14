/** Case- and accent-insensitive form of a name for search. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/** True if every word of the query starts some word of the name ("al ra" matches "Alex Ramos"). */
export function matchesName(name: string, query: string): boolean {
  const q = fold(query)
  if (!q) return true
  const words = fold(name).split(' ')
  return q.split(' ').every((part) => words.some((w) => w.startsWith(part))) || fold(name).includes(q)
}

export const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
