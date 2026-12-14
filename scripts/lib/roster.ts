/** roster.csv: one name per line, optional quotes, optional "name" header. */
export function parseRoster(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^"(.*)"$/, '$1').trim()) // one name per line; optional quotes
    .filter((name, i) => name.length > 0 && !(i === 0 && name.toLowerCase() === 'name')) // optional header
}
