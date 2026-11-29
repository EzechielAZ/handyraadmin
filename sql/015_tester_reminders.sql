-- 015 — Relances régulières des testeurs (e-mail), planifiées par pg_cron
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

ALTER TABLE docs.test_testers ADD COLUMN IF NOT EXISTS reminders_off boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS docs.test_reminders (
  id_reminder uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tester_id   uuid NOT NULL REFERENCES docs.test_testers(id_tester) ON DELETE CASCADE,
  kind        varchar(12) NOT NULL,            -- START | CONTINUE
  pending     integer NOT NULL DEFAULT 0,
  status      varchar(10) NOT NULL DEFAULT 'SENT',
  error       text,
  sent_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_test_reminders_tester ON docs.test_reminders (tester_id, sent_at DESC);
REVOKE ALL ON docs.test_reminders FROM PUBLIC, anon, authenticated;

-- Candidats : campagne active, testeur ayant des tests en attente, silencieux depuis 2 jours,
-- dernière relance > 2 jours (un rappel tous les 3 jours environ), 5 relances maximum, désinscription respectée.
CREATE OR REPLACE FUNCTION public.reminders_due()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'docs','public','pg_temp' AS $$
  SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (
    SELECT jsonb_build_object(
      'testerId', t.id_tester, 'token', t.invite_token, 'email', t.email, 'name', t.full_name,
      'campaign', c.name, 'build', c.app_build,
      'done', (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester AND r.campaign_id = c.id_campaign AND r.status IN ('PASSED','FAILED','BLOCKED','SKIPPED')),
      'pending', p.n, 'minutes', p.mins, 'titles', p.titles,
      'newCount', (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester AND r.campaign_id = c.id_campaign
                    AND r.status = 'ASSIGNED' AND r.assigned_at > now() - interval '7 days')) AS x
    FROM docs.test_testers t
    JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id AND c.status = 'ACTIVE' AND c.deleted_at IS NULL
         AND (c.ends_at IS NULL OR c.ends_at > now())
    CROSS JOIN LATERAL (
      SELECT count(*) AS n, coalesce(sum(s.estimated_minutes), 0) AS mins,
             (array_agg(s.title ORDER BY sc.position, s.code))[1:4] AS titles
        FROM docs.test_runs r
        JOIN docs.test_scenarios s ON s.id_scenario = r.scenario_id
        LEFT JOIN docs.test_campaign_scenarios sc ON sc.campaign_id = r.campaign_id AND sc.scenario_id = r.scenario_id
       WHERE r.tester_id = t.id_tester AND r.campaign_id = c.id_campaign AND r.status IN ('ASSIGNED','IN_PROGRESS')) p
    WHERE t.status IN ('INVITED','ACTIVE') AND NOT t.reminders_off AND p.n > 0
      AND greatest(coalesce(t.last_seen_at, t.invited_at), t.invited_at) < now() - interval '2 days'
      AND (SELECT count(*) FROM docs.test_reminders m WHERE m.tester_id = t.id_tester AND m.status = 'SENT') < 5
      AND NOT EXISTS (SELECT 1 FROM docs.test_reminders m WHERE m.tester_id = t.id_tester AND m.sent_at > now() - interval '2 days 12 hours')
  ) q
$$;

CREATE OR REPLACE FUNCTION public.reminders_mark(p_tester uuid, p_kind text, p_pending int, p_status text, p_error text DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'docs','public','pg_temp' AS $$
  INSERT INTO docs.test_reminders (tester_id, kind, pending, status, error) VALUES (p_tester, p_kind, p_pending, p_status, p_error)
$$;

-- Désinscription depuis le lien de l'e-mail
CREATE OR REPLACE FUNCTION public.portal_reminders_off(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'docs','public','pg_temp' AS $fn$
BEGIN
  UPDATE docs.test_testers SET reminders_off = true WHERE invite_token = p_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lien invalide'; END IF;
  RETURN jsonb_build_object('ok', true);
END $fn$;

REVOKE ALL ON FUNCTION public.reminders_due(), public.reminders_mark(uuid,text,int,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reminders_due(), public.reminders_mark(uuid,text,int,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.portal_reminders_off(text) TO anon, authenticated, service_role;

-- Planification : tous les jours à 08:00 UTC (09:00 au Bénin) ; l'écart minimum entre deux relances est de 2,5 jours.
SELECT cron.unschedule('tester-reminders') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'tester-reminders');
SELECT cron.schedule('tester-reminders', '0 8 * * *', $cron$
  SELECT net.http_post(
    url := replace(c.url, 'notify-admin', 'send-tester-reminders'),
    headers := jsonb_build_object('Content-Type','application/json','x-notify-secret', c.secret),
    body := '{}'::jsonb)
  FROM docs.admin_notify_config c WHERE c.id = 1 AND c.enabled AND c.url IS NOT NULL
$cron$);
NOTIFY pgrst, 'reload schema';
COMMIT;
