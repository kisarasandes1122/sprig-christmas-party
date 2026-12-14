import { useState, type FormEvent, type ReactNode } from 'react'
import { useAdminPin } from '../hooks/useAdminPin'
import { toApiError, verifyPin } from '../lib/teamsApi'
import { Sparkle } from './Sparkle'
import { Button } from './ui/Button'

type Props = {
  title: string
  intro: string
  children: (pin: string, lock: () => void) => ReactNode
}

/**
 * Asks for the admin PIN, checks it server-side (verify_admin_pin), then keeps
 * it in sessionStorage for this tab. Every privileged call re-checks it anyway.
 */
export function PinGate({ title, intro, children }: Props) {
  const { pin, setPin, lock } = useAdminPin()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (pin) return <>{children(pin, lock)}</>

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!value.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      if (await verifyPin(value.trim())) setPin(value.trim())
      else setError("That PIN didn't work. Try again.")
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="card relative mx-auto w-full max-w-sm text-center">
      <Sparkle size={26} color="electric" className="absolute -top-3 -right-3" />
      <h2 className="font-display text-2xl font-black italic">{title}</h2>
      <p className="mt-2 text-sm text-navy/80">{intro}</p>
      <label htmlFor="admin-pin" className="label mt-5 block text-electric-ink">
        Admin PIN
      </label>
      <input
        id="admin-pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="mt-2 w-full rounded-2xl border-2 border-navy bg-cream px-4 py-3 text-center text-2xl font-bold tracking-[0.4em] focus:outline-none focus-visible:ring-4 focus-visible:ring-electric/40"
        aria-describedby={error ? 'pin-error' : undefined}
        aria-invalid={error ? true : undefined}
      />
      {error && (
        <p id="pin-error" role="alert" className="mt-3 text-sm font-semibold text-[#B01560]">
          {error}
        </p>
      )}
      <Button type="submit" block className="mt-5" disabled={busy || !value.trim()}>
        {busy ? 'Checking…' : 'Unlock'}
      </Button>
      <p className="mt-3 text-xs text-navy/70">Remembered for this tab only.</p>
    </form>
  )
}
