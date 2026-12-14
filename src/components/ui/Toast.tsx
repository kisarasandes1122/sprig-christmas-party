import { useEffect } from 'react'

/** Small message above the mobile tab bar. Re-key it to show a new message. */
export function Toast({ message, onDone, ms = 4000 }: { message: string; onDone: () => void; ms?: number }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, ms)
    return () => window.clearTimeout(t)
  }, [onDone, ms])
  return (
    <div
      role="status"
      className="toast-in fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[80] w-max max-w-[92vw] rounded-full border-2 border-navy bg-navy px-5 py-3 text-center font-bold text-white shadow-[4px_4px_0_0_var(--color-electric)] md:bottom-8"
    >
      {message}
    </div>
  )
}
