import { useEffect, useState } from 'react'
import { PageHeader } from '../components/PageHeader'
import { PinGate } from '../components/PinGate'
import { AdminBeerPong } from './admin/AdminBeerPong'
import { AdminPhotos } from './admin/AdminPhotos'
import { AdminScores } from './admin/AdminScores'
import { AdminTeams } from './admin/AdminTeams'
import { AdminVoting } from './admin/AdminVoting'

const TABS = [
  { id: 'teams', label: 'Teams' },
  { id: 'scores', label: 'Scores' },
  { id: 'beer-pong', label: 'Beer Pong' },
  { id: 'voting', label: 'Voting' },
  { id: 'photos', label: 'Photos' },
] as const
type TabId = (typeof TABS)[number]['id']

function tabFromHash(): TabId {
  const h = window.location.hash.slice(1)
  return TABS.some((t) => t.id === h) ? (h as TabId) : 'teams'
}

export default function AdminPage() {
  const [tab, setTab] = useState<TabId>(tabFromHash)
  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <>
      <PageHeader eyebrow="Party control room" title="Admin" />
      <div className="mx-auto max-w-4xl px-5 pb-16">
        <PinGate title="Admin" intro="Enter the admin PIN to manage teams, scores, the tournament, voting and photos.">
          {(pin, lock) => (
            <>
              <div role="tablist" aria-label="Admin sections" className="mb-6 flex flex-wrap gap-2">
                {TABS.map((t) => (
                  <a
                    key={t.id}
                    href={`#${t.id}`}
                    role="tab"
                    aria-selected={tab === t.id}
                    aria-controls={`panel-${t.id}`}
                    className={`rounded-full border-2 border-navy px-4 py-2 text-sm font-extrabold ${tab === t.id ? 'bg-navy text-white' : 'bg-white'}`}
                  >
                    {t.label}
                  </a>
                ))}
              </div>
              <div role="tabpanel" id={`panel-${tab}`}>
                {tab === 'teams' && <AdminTeams pin={pin} lock={lock} />}
                {tab === 'beer-pong' && <AdminBeerPong pin={pin} lock={lock} />}
                {tab === 'scores' && <AdminScores pin={pin} lock={lock} />}
                {tab === 'voting' && <AdminVoting pin={pin} lock={lock} />}
                {tab === 'photos' && <AdminPhotos pin={pin} lock={lock} />}
              </div>
            </>
          )}
        </PinGate>
      </div>
    </>
  )
}
