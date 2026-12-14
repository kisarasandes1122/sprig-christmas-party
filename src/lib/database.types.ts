/**
 * Hand-written types matching supabase/migrations. Keep in sync, or
 * regenerate with: npx supabase gen types typescript --linked > src/lib/database.types.ts
 */

export type MatchStage = 'group' | 'final'
export type MatchStatus = 'scheduled' | 'live' | 'done'

export type Team = {
  id: number
  name: string
  leader: string
  color: string
  sort_order: number
}

export type Attendee = {
  id: string
  name: string
  team_id: number | null
  is_leader: boolean
  is_walkin: boolean
  checked_in_at: string | null
  created_at: string
}

export type Match = {
  id: string
  stage: MatchStage
  round: number
  table_no: number | null
  team_a: number | null
  team_b: number | null
  score_a: number | null
  score_b: number | null
  status: MatchStatus
}

export type Photo = {
  id: string
  path: string
  thumb_path: string
  uploader_name: string | null
  hidden: boolean
  created_at: string
}

export type TeamCount = { team_id: number; member_count: number }

/** jsonb returned by assign_team (0007_team_assignment.sql). Keys of counts are team ids. */
export type AssignResult = {
  team: Team
  attendee_id: string
  eligible_team_ids: number[]
  counts_before: Record<string, number>
  counts: Record<string, number>
}

type Table<Row, Insert = never> = {
  Row: Row
  Insert: Insert
  Update: never
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      teams: Table<Team>
      attendees: Table<Attendee>
      matches: Table<Match>
      // Anon may insert only these columns (see 0002_rls_policies.sql).
      photos: Table<Photo, { path: string; thumb_path: string; uploader_name?: string | null }>
    }
    Views: {
      team_counts: { Row: TeamCount; Relationships: [] }
    }
    Functions: {
      verify_admin_pin: { Args: { pin: string }; Returns: boolean }
      admin_import_attendees: { Args: { pin: string; names: string[] }; Returns: number }
      assign_team: { Args: { p_pin: string; p_attendee_id: string }; Returns: AssignResult }
      add_walkin: { Args: { p_pin: string; p_name: string }; Returns: Attendee }
      admin_reassign: { Args: { p_pin: string; p_attendee_id: string; p_team_id: number }; Returns: Attendee }
      admin_unassign: { Args: { p_pin: string; p_attendee_id: string }; Returns: Attendee }
      admin_reset_teams: { Args: { p_pin: string }; Returns: number }
      admin_remove_attendee: { Args: { p_pin: string; p_attendee_id: string }; Returns: boolean }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
