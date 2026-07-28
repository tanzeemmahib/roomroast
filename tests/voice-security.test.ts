import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const migrationPath = "supabase/migrations/20260725130000_roomroast_voice.sql";
const sql = readFileSync(migrationPath, "utf8");

function functionBody(name: string): string {
  const match = sql.match(
    new RegExp(`create function public\\.${name}\\b[\\s\\S]+?\\n\\$\\$;`, "i"),
  );
  assert.ok(match, `${name} must exist in the voice migration.`);
  return match[0];
}

test("voice data is private and only directed ephemeral signalling reaches Realtime", () => {
  for (const table of [
    "roomroast_voice_sessions",
    "roomroast_voice_restrictions",
    "roomroast_voice_signals",
  ]) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
    assert.match(
      sql,
      new RegExp(`revoke all privileges on table public\\.${table} from authenticated`, "i"),
    );
    assert.doesNotMatch(
      sql,
      new RegExp(`grant (?:insert|update|delete) on (?:table )?public\\.${table} to authenticated`, "i"),
    );
  }

  assert.match(sql, /create policy roomroast_voice_signals_recipient_read/i);
  assert.match(sql, /roomroast_can_receive_voice_signal\(room_id, recipient_session_id\)/i);
  assert.match(sql, /expires_at operator\(pg_catalog\.>\) pg_catalog\.now\(\)/i);
  assert.match(
    sql,
    /alter publication supabase_realtime add table public\.roomroast_voice_signals/i,
  );
  assert.doesNotMatch(
    sql,
    /alter publication supabase_realtime add table public\.roomroast_voice_(?:sessions|restrictions)/i,
  );
});

test("voice membership and authority are derived from auth.uid", () => {
  for (const name of [
    "roomroast_get_voice_state",
    "roomroast_set_voice_enabled",
    "roomroast_join_voice",
    "roomroast_activate_voice",
    "roomroast_voice_heartbeat",
    "roomroast_leave_voice",
    "roomroast_send_voice_signal",
    "roomroast_moderate_voice",
    "roomroast_get_pending_voice_signals",
  ]) {
    const body = functionBody(name);
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog/i);
    assert.match(body, /auth\.uid\(\)/i);
  }

  assert.doesNotMatch(
    sql,
    /create function public\.roomroast_(?:get_voice_state|set_voice_enabled|join_voice|activate_voice|voice_heartbeat|leave_voice|send_voice_signal|moderate_voice)\([^)]*p_auth_user_id/i,
  );
  assert.doesNotMatch(sql, /\bp_sender_player_id\s+pg_catalog\.uuid/i);
  assert.match(functionBody("roomroast_set_voice_enabled"), /ROOMROAST_NOT_HOST/i);
  assert.match(functionBody("roomroast_moderate_voice"), /ROOMROAST_NOT_HOST/i);
});

test("voice sessions are short-lived, bounded, and newest-session-wins", () => {
  const join = functionBody("roomroast_join_voice");
  assert.match(sql, /roomroast_voice_sessions_one_live_player_idx/i);
  assert.match(join, /status = 'replaced'/i);
  assert.match(join, /end_reason = 'replaced'/i);
  assert.match(join, /interval '45 seconds'/i);
  assert.match(join, /v_active_count operator\(pg_catalog\.>=\) 6/i);
  assert.match(join, /ROOMROAST_VOICE_FULL/i);
  assert.match(sql, /roomroast_voice_sessions_expiry_idx/i);
});

test("signalling validates direction, ownership, payload size, and flood limits", () => {
  const send = functionBody("roomroast_send_voice_signal");
  const validate = functionBody("roomroast_validate_voice_signal");

  assert.match(sql, /check \(pg_catalog\.octet_length\(payload::pg_catalog\.text\)[\s\S]+?65536\)/i);
  assert.match(sql, /check \(sender_session_id operator\(pg_catalog\.<>\) recipient_session_id\)/i);
  assert.match(send, /identity\.auth_user_id operator\(pg_catalog\.=\) v_auth_user_id/i);
  assert.match(send, /recipient\.room_id operator\(pg_catalog\.=\) v_room\.id/i);
  assert.match(send, /ROOMROAST_VOICE_SIGNAL_RATE_LIMITED/i);
  assert.match(send, /v_signal_count operator\(pg_catalog\.>=\) 80/i);
  assert.match(send, /v_description_count operator\(pg_catalog\.>=\) 12/i);
  assert.match(validate, /char_length\(p_payload->>'sdp'\) between 1 and 32768/i);
  assert.match(validate, /char_length\(p_payload->>'candidate'\) <= 4096/i);
  assert.match(sql, /interval '2 minutes'/i);

  const authPosition = send.indexOf("identity.auth_user_id");
  const duplicatePosition = send.indexOf("select signal.* into v_existing");
  assert.ok(authPosition >= 0 && duplicatePosition > authPosition);
});

test("voice RPC grants are authenticated-only and internals remain private", () => {
  for (const name of [
    "roomroast_get_voice_state",
    "roomroast_set_voice_enabled",
    "roomroast_join_voice",
    "roomroast_activate_voice",
    "roomroast_voice_heartbeat",
    "roomroast_leave_voice",
    "roomroast_send_voice_signal",
    "roomroast_moderate_voice",
    "roomroast_get_pending_voice_signals",
  ]) {
    assert.match(
      sql,
      new RegExp(`revoke all on function public\\.${name}[\\s\\S]+?from anon`, "i"),
    );
    assert.match(
      sql,
      new RegExp(`grant execute on function public\\.${name}[\\s\\S]+?to authenticated`, "i"),
    );
  }

  for (const name of [
    "roomroast_invalidate_voice_room",
    "roomroast_record_voice_session_event",
    "roomroast_expire_voice_state",
    "roomroast_build_voice_state",
    "roomroast_validate_voice_signal",
    "roomroast_can_receive_voice_signal",
  ]) {
    assert.match(
      sql,
      new RegExp(`revoke all on function public\\.${name}[\\s\\S]+?from authenticated`, "i"),
    );
  }
});

test("voice metadata records lifecycle only and never records media or signalling payloads", () => {
  const eventTrigger = functionBody("roomroast_record_voice_session_event");
  assert.match(eventTrigger, /'voice\.joined'/i);
  assert.match(eventTrigger, /'voice\.reconnect\.started'/i);
  assert.match(eventTrigger, /'voice\.connection\.degraded'/i);
  assert.match(eventTrigger, /'voice\.left'/i);
  assert.doesNotMatch(eventTrigger, /\b(?:sdp|candidate|payload|access_token|audio)\b/i);
  assert.doesNotMatch(sql, /\b(?:audio_blob|audio_data|recording_url)\b/i);
});
