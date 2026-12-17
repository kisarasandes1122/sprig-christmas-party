/**
 * Hand-written types matching supabase/migrations. Keep in sync, or
 * regenerate with: npx supabase gen types typescript --linked > src/lib/database.types.ts
 */

export type MatchStage = 'group' | 'final'
export type MatchStatus = 'scheduled' | 'live' | 'done'

export type Team = {
  id: number
  name: string
  /** Unused since 0012: the leader is the member with is_leader. */
  leader: string | null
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
  /** Best outfit category, tagged by the admin (0013). */
  gender: Gender | null
}

export type Gender = 'men' | 'women'
export type VoteStatus = 'closed' | 'open' | 'revealed'

/** vote_public_state() (0013_outfit_vote.sql). Winners only once revealed; ties list everyone. */
export type VotePublicState = {
  status: VoteStatus
  voters: number
  winners: Partial<Record<Gender, { id: string; name: string; votes: number }[]>> | null
}

/** admin_vote_results() (0013_outfit_vote.sql). */
export type VoteResults = {
  status: VoteStatus
  tallies: { category: Gender; nominee_id: string; name: string; votes: number }[]
  votes: { id: string; category: Gender; voter_id: string; voter: string; nominee_id: string; nominee: string; updated_at: string }[]
}

export type Game = { id: string; name: string; sort_order: number }
export type TeamScore = { game_id: string; team_id: number; points: number; updated_at: string }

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
  /** Full-image size in px (null for rows from before migration 0009). */
  width: number | null
  height: number | null
  hidden: boolean
  created_at: string
}

export type StorageUsage = { objects: number; bytes: number; original_bytes: number; thumb_bytes: number }

export type TeamCount = { team_id: number; member_count: number }

/** Row of beer_pong_standings() (0008_beer_pong.sql). */
export type Standing = {
  team_id: number
  played: number
  wins: number
  losses: number
  cups_for: number
  cups_against: number
  cup_diff: number
  rank: number
  /** Level with another team on every tiebreak: needs an admin decision. */
  tied: boolean
}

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
      games: Table<Game>
      team_scores: Table<TeamScore>
      // Anon may insert only these columns (see 0002_rls_policies.sql).
      photos: Table<Photo, { path: string; thumb_path: string; uploader_name?: string | null; width?: number | null; height?: number | null }>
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
      admin_rename_team: { Args: { p_pin: string; p_team_id: number; p_name: string }; Returns: Team }
      admin_set_leader: { Args: { p_pin: string; p_team_id: number; p_attendee_id: string | null }; Returns: boolean }
      cast_vote: { Args: { p_voter_id: string; p_category: Gender; p_nominee_id: string }; Returns: { category: Gender; nominee_id: string } }
      vote_public_state: { Args: Record<string, never>; Returns: VotePublicState }
      admin_set_gender: { Args: { p_pin: string; p_attendee_id: string; p_gender: Gender | null }; Returns: Attendee }
      admin_set_vote_status: { Args: { p_pin: string; p_status: VoteStatus }; Returns: VoteStatus }
      admin_vote_results: { Args: { p_pin: string }; Returns: VoteResults }
      admin_delete_vote: { Args: { p_pin: string; p_vote_id: string }; Returns: boolean }
      admin_set_score: { Args: { p_pin: string; p_game_id: string; p_team_id: number; p_points: number }; Returns: TeamScore }
      beer_pong_standings: { Args: Record<string, never>; Returns: Standing[] }
      generate_group_schedule: { Args: { p_pin: string; p_force?: boolean }; Returns: number }
      set_match_status: { Args: { p_pin: string; p_match_id: string; p_status: MatchStatus }; Returns: Match }
      record_result: {
        Args: { p_pin: string; p_match_id: string; p_score_a: number; p_score_b: number; p_overtime?: boolean }
        Returns: Match
      }
      admin_list_photos: { Args: { p_pin: string }; Returns: Photo[] }
      set_photo_hidden: { Args: { p_pin: string; p_photo_id: string; p_hidden: boolean }; Returns: Photo }
      admin_storage_usage: { Args: { p_pin: string }; Returns: StorageUsage[] }
      generate_final: {
        Args: { p_pin: string; p_force?: boolean; p_team_a?: number; p_team_b?: number }
        Returns: Match
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
