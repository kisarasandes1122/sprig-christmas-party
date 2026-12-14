import { useEffect, useState } from 'react'
import { useOnline } from '../hooks/useOnline'

/** Site-wide strip shown while the device has no network. Pages keep their last data and catch up when it's back. */
export function OfflineBanner() {
  const online = useOnline()
  if (online) return null
  return (
    <div role="status" className="bg-[#B01560] px-4 py-2 text-center text-sm font-bold text-white">
      You&apos;re offline. Showing what we had; it&apos;ll catch up when you&apos;re back.
    </div>
  )
}

/**
 * Big banner for the check-in kiosk: shown when the device is offline, or when
 * the live connection to the database has been down for a few seconds.
 * (The data hooks keep retrying on their own; this just makes it visible.)
 */
export function KioskConnectionBanner({ live }: { live: boolean }) {
  const online = useOnline()
  if (online && live) return null
  // Re-mounts (and restarts the grace period) each time the state changes.
  return <DelayedKioskBanner key={online ? 'socket' : 'offline'} delayMs={online ? 4000 : 0} offline={!online} />
}

function DelayedKioskBanner({ delayMs, offline }: { delayMs: number; offline: boolean }) {
  const [show, setShow] = useState(delayMs === 0)
  useEffect(() => {
    if (delayMs === 0) return
    const t = window.setTimeout(() => setShow(true), delayMs)
    return () => window.clearTimeout(t)
  }, [delayMs])
  if (!show) return null
  return (
    <div role="status" aria-live="assertive" className="sticky top-0 z-[70] -mx-4 mb-2 flex items-center justify-center gap-3 bg-[#B01560] px-4 py-3 text-center text-white shadow-lg">
      <span aria-hidden="true" className="inline-block h-3 w-3 animate-pulse rounded-full bg-white motion-reduce:animate-none" />
      <span>
        <strong className="block text-lg">Connection lost, retrying…</strong>
        <span className="text-sm">
          {offline ? 'No internet on this device. Check the Wi-Fi or hotspot.' : 'Waiting for the server.'} If it doesn&apos;t come back, use the
          paper list and assign teams in Admin later.
        </span>
      </span>
    </div>
  )
}
