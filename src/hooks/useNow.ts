import { useEffect, useState } from 'react'
import { parseNowOverride } from '../lib/time'

/**
 * Offset (ms) between the simulated clock and the real one. With
 * `?now=2026-12-18T11:00` the page behaves as if it's that moment
 * (Colombo time) and keeps ticking from there. Read once per page load.
 */
function readOffset(): number {
  if (typeof window === 'undefined') return 0
  const override = parseNowOverride(new URLSearchParams(window.location.search).get('now'))
  return override === null ? 0 : override - Date.now()
}

const offset = readOffset()

export const isNowOverridden = offset !== 0

/** Current time in epoch ms (honouring ?now=), re-rendering every `intervalMs`. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now() + offset)
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset)
    const id = window.setInterval(tick, intervalMs)
    // Catch up immediately when a phone wakes the tab.
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [intervalMs])
  return now
}
