import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router'
import PublicTeamsView from './teams/PublicTeamsView'

// The kiosk (wheel, confetti, sounds) is only needed on the entrance device.
const KioskView = lazy(() => import('./teams/KioskView'))

export default function TeamsPage() {
  const [params] = useSearchParams()
  if (params.get('mode') === 'kiosk') {
    return (
      <Suspense fallback={<p className="label p-10 text-center text-navy/70">Loading kiosk…</p>}>
        <KioskView />
      </Suspense>
    )
  }
  return <PublicTeamsView />
}
