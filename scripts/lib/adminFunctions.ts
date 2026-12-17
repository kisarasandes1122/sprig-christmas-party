/**
 * Every PIN-protected database function, with harmless sample arguments.
 * Used to prove that each one rejects a wrong or missing PIN (scripts/verify-security.ts
 * against the real project, scripts/db-test/hardening.ts locally). The local test also
 * checks this list against the database, so a new admin function can't be forgotten.
 */
const NIL = '00000000-0000-0000-0000-000000000000'

export const ADMIN_FUNCTIONS: { name: string; pinArg: string; args: Record<string, unknown> }[] = [
  { name: 'admin_import_attendees', pinArg: 'pin', args: { names: ['Nobody Real'] } },
  { name: 'add_walkin', pinArg: 'p_pin', args: { p_name: 'Nobody Real' } },
  { name: 'assign_team', pinArg: 'p_pin', args: { p_attendee_id: NIL } },
  { name: 'admin_reassign', pinArg: 'p_pin', args: { p_attendee_id: NIL, p_team_id: 1 } },
  { name: 'admin_unassign', pinArg: 'p_pin', args: { p_attendee_id: NIL } },
  { name: 'admin_reset_teams', pinArg: 'p_pin', args: {} },
  { name: 'admin_remove_attendee', pinArg: 'p_pin', args: { p_attendee_id: NIL } },
  { name: 'generate_group_schedule', pinArg: 'p_pin', args: { p_force: false } },
  { name: 'set_match_status', pinArg: 'p_pin', args: { p_match_id: NIL, p_status: 'live' } },
  { name: 'record_result', pinArg: 'p_pin', args: { p_match_id: NIL, p_score_a: 10, p_score_b: 0, p_overtime: false } },
  { name: 'generate_final', pinArg: 'p_pin', args: { p_force: false } },
  { name: 'admin_list_photos', pinArg: 'p_pin', args: {} },
  { name: 'set_photo_hidden', pinArg: 'p_pin', args: { p_photo_id: NIL, p_hidden: true } },
  { name: 'admin_storage_usage', pinArg: 'p_pin', args: {} },
  // Wrong phrase on purpose: even a broken PIN check could not wipe anything.
  { name: 'admin_reset_event', pinArg: 'p_pin', args: { p_confirm: 'not the phrase' } },
  { name: 'admin_list_storage_objects', pinArg: 'p_pin', args: { p_after: '', p_limit: 1 } },
  { name: 'admin_end_photo_purge', pinArg: 'p_pin', args: {} },
  { name: 'admin_rename_team', pinArg: 'p_pin', args: { p_team_id: 1, p_name: 'Hacked' } },
  { name: 'admin_set_leader', pinArg: 'p_pin', args: { p_team_id: 1, p_attendee_id: null } },
  { name: 'admin_set_gender', pinArg: 'p_pin', args: { p_attendee_id: NIL, p_gender: 'men' } },
  { name: 'admin_set_vote_status', pinArg: 'p_pin', args: { p_status: 'revealed' } },
  { name: 'admin_vote_results', pinArg: 'p_pin', args: {} },
  { name: 'admin_delete_vote', pinArg: 'p_pin', args: { p_vote_id: NIL } },
  { name: 'admin_set_score', pinArg: 'p_pin', args: { p_game_id: 'bingo', p_team_id: 1, p_points: 999 } },
]

/** The error require_admin() raises (SQLSTATE 28P01). */
export const isPinError = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '28P01' || /invalid admin pin/i.test(e.message ?? ''))
