-- 017 — Le portail respecte l'ordre des scénarios défini dans la campagne (flèches ↑/↓ de l'onglet Scénarios).
-- Avant : tri par priorité puis code. Maintenant : position dans la campagne, puis priorité, puis code.
BEGIN;
CREATE OR REPLACE FUNCTION admin.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; c docs.test_campaigns%ROWTYPE; v jsonb;
BEGIN
  t := admin._portal_tester(p_token);
  UPDATE docs.test_testers SET
    status = CASE WHEN status = 'INVITED' THEN 'ACTIVE' ELSE status END,
    joined_at = coalesce(joined_at, now()), last_seen_at = now(),
    platform = coalesce(CASE WHEN p_device->>'platform' IN ('ANDROID','IOS') THEN p_device->>'platform' END, platform),
    device_model = coalesce(nullif(left(btrim(coalesce(p_device->>'deviceModel','')),80),''), device_model),
    os_version = coalesce(nullif(left(btrim(coalesce(p_device->>'osVersion','')),40),''), os_version),
    full_name = coalesce(nullif(left(btrim(coalesce(p_device->>'fullName','')),120),''), full_name)
  WHERE id_tester = t.id_tester RETURNING * INTO t;
  SELECT * INTO c FROM docs.test_campaigns WHERE id_campaign = t.campaign_id;

  WITH latest AS (
    SELECT DISTINCT ON (r.scenario_id) r.* FROM docs.test_runs r
     WHERE r.tester_id = t.id_tester ORDER BY r.scenario_id, r.attempt DESC)
  SELECT jsonb_build_object(
    'tester', jsonb_build_object('fullName', t.full_name, 'profile', t.profile, 'platform', t.platform,
               'deviceModel', t.device_model, 'osVersion', t.os_version),
    'campaign', jsonb_build_object('code', c.code, 'name', c.name, 'status', c.status, 'appBuild', c.app_build),
    'runs', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id', l.id_run, 'code', s.code, 'title', s.title, 'module', s.module, 'priority', s.priority,
        'minutes', s.estimated_minutes, 'status', l.status, 'attempt', l.attempt,
        'stepsTotal', (SELECT count(*) FROM docs.test_run_steps x WHERE x.run_id = l.id_run),
        'stepsDone', (SELECT count(*) FROM docs.test_run_steps x WHERE x.run_id = l.id_run AND x.status <> 'PENDING'))
        ORDER BY (l.status IN ('PASSED','FAILED','BLOCKED','SKIPPED')), cs.position NULLS LAST, s.priority, s.code)
        FROM latest l JOIN docs.test_scenarios s ON s.id_scenario = l.scenario_id
        LEFT JOIN docs.test_campaign_scenarios cs ON cs.campaign_id = l.campaign_id AND cs.scenario_id = l.scenario_id), '[]'::jsonb),
    'findings', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', f.code, 'title', f.title, 'status', f.status,
        'type', f.finding_type, 'createdAt', f.created_at,
        'needsReply', f.status = 'NEED_INFO') ORDER BY f.created_at DESC)
        FROM (SELECT * FROM docs.test_findings WHERE tester_id = t.id_tester ORDER BY created_at DESC LIMIT 100) f), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END $fn$;

NOTIFY pgrst, 'reload schema';
COMMIT;
