import { useCallback, useSyncExternalStore } from 'react'

/**
 * Admin PIN for this browser tab only.
 *
 * Kept in sessionStorage (cleared when the tab closes), never localStorage.
 * The PIN is only ever *checked* server-side: every privileged RPC re-verifies
 * it with require_admin(). Holding it here just saves re-typing it per action.
 */
const KEY = 'sprig-admin-pin'
const listeners = new Set<() => void>()

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

function write(pin: string | null) {
  try {
    if (pin) sessionStorage.setItem(KEY, pin)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Private mode with storage disabled: the PIN just won't survive a reload.
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useAdminPin() {
  const pin = useSyncExternalStore(subscribe, read, () => null)
  const setPin = useCallback((p: string) => write(p), [])
  const lock = useCallback(() => write(null), [])
  return { pin, setPin, lock }
}
