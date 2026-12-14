import { PageHeader } from '../components/PageHeader'
import { PinGate } from '../components/PinGate'
import { AdminTeams } from './admin/AdminTeams'

export default function AdminPage() {
  return (
    <>
      <PageHeader eyebrow="Party control room" title="Admin" />
      <div className="mx-auto max-w-4xl px-5 pb-16">
        <PinGate title="Admin" intro="Enter the admin PIN to manage the roster and teams.">
          {(pin, lock) => <AdminTeams pin={pin} lock={lock} />}
        </PinGate>
      </div>
    </>
  )
}
