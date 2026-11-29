-- 020 — Bilan des relances pour l'admin : qui a repris après un rappel, qui reste silencieux.
CREATE OR REPLACE FUNCTION public.reminders_report()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'docs','public','pg_temp' AS $$
  SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'responded') DESC, x->>'name'), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'name', coalesce(nullif(t.full_name,''), t.email), 'email', t.email,
      'count', m.n, 'lastSent', m.last_sent, 'lastSeen', t.last_seen_at,
      'responded', (t.last_seen_at IS NOT NULL AND t.last_seen_at > m.last_sent),
      'done', (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester AND r.status IN ('PASSED','FAILED','BLOCKED','SKIPPED')),
      'pending', (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester AND r.status IN ('ASSIGNED','IN_PROGRESS'))) AS x
    FROM docs.test_testers t
    JOIN LATERAL (SELECT count(*) n, max(sent_at) last_sent FROM docs.test_reminders WHERE tester_id = t.id_tester AND status = 'SENT') m ON m.n > 0
    WHERE t.status IN ('INVITED','ACTIVE')
  ) q
$$;
REVOKE ALL ON FUNCTION public.reminders_report() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reminders_report() TO service_role;
NOTIFY pgrst, 'reload schema';
