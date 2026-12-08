-- LiveKit-aware call reaper (2026-12-08).
--
-- Before: `cleanup-stale-active-calls` ended every active call 90 s after its last heartbeat.
-- Phones stop heartbeating while a call is healthy (locked screen, background, weak network),
-- so live calls were being cut — 6 in the 30 days to 2026-12-08, all reapedBy=active_reaper.
--
-- After: /api/chat/cron/reap-calls runs every minute. It asks LiveKit who is in the room and only
-- ends a call when fewer than two people are left; otherwise it refreshes the heartbeat. The SQL
-- reaper stays as a slow backstop (10 min) for sessions LiveKit cannot be asked about.
--
-- PREREQUISITE (not in this file — secrets never go in git): Vault secrets
-- `marketplace_app_url` and `marketplace_cron_secret` must exist, and the server's
-- CRON_SECRET / MARKETPLACE_CRON_SECRET must equal `marketplace_cron_secret`. Without them
-- invoke_marketplace_http_cron raises and the HTTP reaper never runs — so apply this file only
-- after the secrets are in place, or calls will be reaped by the backstop alone (10 min).

-- 1) HTTP reaper, every minute.
select cron.unschedule(jobid) from cron.job where jobname = 'call-reaper-livekit';
select cron.schedule(
  'call-reaper-livekit',
  '* * * * *',
  $$select public.invoke_marketplace_http_cron('/api/chat/cron/reap-calls')$$
);

-- 2) SQL reaper becomes the backstop: 90 s -> 600 s.
select cron.unschedule(jobid) from cron.job where jobname = 'cleanup-stale-active-calls';
select cron.schedule(
  'cleanup-stale-active-calls',
  '* * * * *',
  $$SELECT public.cleanup_stale_active_call_sessions(600, 1000)$$
);

-- 3) Drop the duplicate ringing job. `cleanup-stale-ringing-calls` (50 s) already marks an
--    unanswered call 'missed' with ended_at; this older job marked it 'ended' with no ended_at,
--    so a call that lost the race showed as a normal ended call instead of a missed one.
select cron.unschedule(jobid) from cron.job where jobname = 'end_ringing_calls';
