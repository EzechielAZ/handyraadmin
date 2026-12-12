-- ═══════════════════════════════════════════════════════════════════════
--  037 — Clôture programmée d'une campagne de tests
--  À l'heure dite : e-mails aux testeurs (3 gabarits), rapport à l'équipe, campagne → COMPLETED.
--  docs.campaign_wrapup(code, dry) : dry=true renvoie la charge utile SANS rien envoyer ni clôturer.
--  Planification : cron 'campaign-wrapup' (une seule exécution, le job se supprime lui-même).
--  Pré-requis : edge function campaign-wrapup (--no-verify-jwt), docs.admin_notify_config.
-- ═══════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION docs.campaign_wrapup_payload(
  p_code text, p_exclude text[] DEFAULT ARRAY['Ezechiel Azon'], p_spare text[] DEFAULT ARRAY['ZINSOU Richnie'])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'docs','admin','public','pg_temp' AS $fn$
DECLARE c docs.test_campaigns%ROWTYPE; v_testers jsonb;
BEGIN
  SELECT * INTO c FROM docs.test_campaigns WHERE code = p_code AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne % introuvable', p_code; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'name', x.full_name, 'email', x.email, 'status', x.status, 'lastSeen', x.last_seen_at,
           'done', x.done, 'total', x.total, 'steps', x.steps, 'findings', x.findings,
           'group', CASE WHEN x.steps > 0 OR x.findings > 0 THEN 'CONTRIBUTOR'
                         WHEN x.status = 'ACTIVE' AND coalesce(x.full_name,'') <> ALL(p_spare) THEN 'ZERO'
                         ELSE 'THANKS' END) ORDER BY x.steps DESC, x.full_name), '[]'::jsonb)
    INTO v_testers
    FROM (SELECT t.full_name, t.email, t.status, t.last_seen_at,
                 (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester AND r.status IN ('PASSED','FAILED','BLOCKED','SKIPPED')) AS done,
                 (SELECT count(*) FROM docs.test_runs r WHERE r.tester_id = t.id_tester) AS total,
                 (SELECT count(*) FROM docs.test_run_steps s JOIN docs.test_runs r ON r.id_run = s.run_id WHERE r.tester_id = t.id_tester AND s.status <> 'PENDING') AS steps,
                 (SELECT count(*) FROM docs.test_findings f WHERE f.tester_id = t.id_tester) AS findings
            FROM docs.test_testers t
           WHERE t.campaign_id = c.id_campaign AND t.status NOT IN ('REMOVED','DECLINED') AND t.email IS NOT NULL
             AND coalesce(t.full_name,'') <> ALL(p_exclude)) x;
  RETURN jsonb_build_object(
    'campaign', jsonb_build_object('code', c.code, 'name', c.name, 'startsAt', c.starts_at, 'endsAt', c.ends_at),
    'readiness', admin._tests_readiness(c.id_campaign),
    'testers', v_testers,
    'findings', jsonb_build_object(
       'total', (SELECT count(*) FROM docs.test_findings WHERE campaign_id = c.id_campaign),
       'byStatus', COALESCE((SELECT jsonb_object_agg(s, n) FROM (SELECT status s, count(*) n FROM docs.test_findings WHERE campaign_id = c.id_campaign GROUP BY 1) q), '{}'::jsonb)),
    'feedback', (SELECT jsonb_build_object('count', count(*), 'avg', round(avg((to_jsonb(f)->>'rating')::numeric), 1))
                   FROM docs.test_feedback f JOIN docs.test_testers t ON t.id_tester = f.tester_id WHERE t.campaign_id = c.id_campaign),
    'excluded', p_exclude);
END $fn$;

CREATE OR REPLACE FUNCTION docs.campaign_wrapup(p_code text, p_dry boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'docs','admin','public','net','pg_temp' AS $fn$
DECLARE c docs.test_campaigns%ROWTYPE; v jsonb; n docs.admin_notify_config%ROWTYPE;
BEGIN
  SELECT * INTO c FROM docs.test_campaigns WHERE code = p_code AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne % introuvable', p_code; END IF;
  IF c.status = 'COMPLETED' THEN RETURN jsonb_build_object('skipped', 'already_completed'); END IF;
  v := docs.campaign_wrapup_payload(p_code);
  IF p_dry THEN RETURN v; END IF;
  SELECT * INTO n FROM docs.admin_notify_config WHERE id = 1;
  IF NOT FOUND OR n.url IS NULL OR n.secret IS NULL THEN RAISE EXCEPTION 'admin_notify_config manquante'; END IF;
  PERFORM net.http_post(url := replace(n.url, 'notify-admin', 'campaign-wrapup'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', n.secret),
    body := v, timeout_milliseconds := 10000);
  UPDATE docs.test_campaigns
     SET status = 'COMPLETED', closed_at = now(),
         closing_report = (v->'readiness') || jsonb_build_object('reason', 'Clôture programmée')
   WHERE id_campaign = c.id_campaign;
  BEGIN PERFORM cron.unschedule('campaign-wrapup'); EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN jsonb_build_object('mailing', jsonb_array_length(v->'testers'), 'closed', true);
END $fn$;

REVOKE ALL ON FUNCTION docs.campaign_wrapup_payload(text, text[], text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION docs.campaign_wrapup(text, boolean) FROM PUBLIC, anon, authenticated;

-- Samedi 12 décembre 2026, 20h00 (Cotonou, UTC+1) = 19:00 UTC
SELECT cron.schedule('campaign-wrapup', '0 19 12 12 *', $$select docs.campaign_wrapup('TC-2026-0003', false)$$);
