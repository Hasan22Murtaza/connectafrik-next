-- call_sessions is written by the website server only (service role). The apps read it and use the
-- call_session_* functions, which run as their owner and are not affected.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.call_sessions FROM anon, authenticated;

-- Clean-up jobs: pg_cron runs them as postgres.
REVOKE EXECUTE ON FUNCTION public.cleanup_stale_active_call_sessions(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_stale_ringing_call_sessions(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cleanup_stale_initiated_call_sessions(integer, integer) FROM PUBLIC, anon, authenticated;
