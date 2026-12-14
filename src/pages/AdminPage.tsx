import { useEffect, useState } from 'react'
import { ComingSoon, PageHeader } from '../components/PageHeader'
import { Card } from '../components/ui/Card'
import type { Team } from '../lib/database.types'
import { getSupabase } from '../lib/supabase'

type TeamsState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ok'; teams: Team[] }

/** TEMPORARY (Phase 1): proves the browser can read from Supabase. Remove in a later phase. */
function SupabaseDebug() {
  const [state, setState] = useState<TeamsState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { data, error } = await getSupabase().from('teams').select('*').order('sort_order')
        if (cancelled) return
        if (error) setState({ status: 'error', message: error.message })
        else setState({ status: 'ok', teams: data })
      } catch (err) {
        if (!cancelled) setState({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <Card label="Debug: teams from Supabase" as="section" className="mx-auto max-w-md">
      {state.status === 'loading' && <p className="text-navy/70">Loading…</p>}
      {state.status === 'error' && (
        <p role="alert" className="rounded-xl border-2 border-[#D6247F] bg-[#D6247F]/10 p-3 text-sm font-semibold">
          {state.message}
        </p>
      )}
      {state.status === 'ok' && (
        <>
          <ul className="space-y-2">
            {state.teams.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-xl border-2 border-navy/15 bg-white px-3 py-2">
                <span className="h-5 w-5 shrink-0 rounded-full border-2 border-navy" style={{ background: t.color }} />
                <span className="font-bold">{t.name}</span>
                <span className="ml-auto text-sm text-navy/70">{t.leader}</span>
              </li>
            ))}
          </ul>
          <p className="label mt-3 text-[10px] text-navy/60">{state.teams.length} teams loaded</p>
        </>
      )}
    </Card>
  )
}

export default function AdminPage() {
  return (
    <>
      <PageHeader eyebrow="Party control room" title="Admin" />
      <ComingSoon>PIN login and party controls arrive in the next phase.</ComingSoon>
      <div className="px-5 pb-16">
        <SupabaseDebug />
      </div>
    </>
  )
}
