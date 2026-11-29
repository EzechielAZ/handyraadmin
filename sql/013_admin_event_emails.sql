-- 013 — E-mails à l'équipe pour les événements majeurs des tests (pg_net → Edge Function notify-admin)
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS docs.admin_notify_config (
  id       int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  url      text,                       -- https://<ref>.supabase.co/functions/v1/notify-admin
  secret   text,                       -- même valeur que le secret NOTIFY_SECRET de la fonction
  enabled  boolean NOT NULL DEFAULT true
);
INSERT INTO docs.admin_notify_config (id) VALUES (1) ON CONFLICT DO NOTHING;
REVOKE ALL ON docs.admin_notify_config FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION docs._notify_admin(p_kind text, p_payload jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','extensions','net','pg_temp' AS $fn$
DECLARE c docs.admin_notify_config%ROWTYPE;
BEGIN
  SELECT * INTO c FROM docs.admin_notify_config WHERE id = 1;
  IF NOT FOUND OR NOT c.enabled OR c.url IS NULL OR c.secret IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(url := c.url,
    headers := jsonb_build_object('Content-Type','application/json','x-notify-secret', c.secret),
    body := jsonb_build_object('kind', p_kind, 'data', p_payload));
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'notify_admin: %', SQLERRM;  -- ne jamais bloquer le portail
END $fn$;

-- Testeur : premier accès au lien
CREATE OR REPLACE FUNCTION docs._trg_tester_joined() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE cname text;
BEGIN
  IF OLD.status = 'INVITED' AND NEW.status = 'ACTIVE' THEN
    SELECT name INTO cname FROM docs.test_campaigns WHERE id_campaign = NEW.campaign_id;
    PERFORM docs._notify_admin('TESTER_JOINED', jsonb_build_object('campaign', cname, 'campaignId', NEW.campaign_id,
      'name', NEW.full_name, 'email', NEW.email, 'device', NEW.device_model, 'os', NEW.os_version, 'platform', NEW.platform));
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_tester_joined ON docs.test_testers;
CREATE TRIGGER trg_tester_joined AFTER UPDATE OF status ON docs.test_testers
  FOR EACH ROW EXECUTE FUNCTION docs._trg_tester_joined();

-- Scénario échoué / bloqué, et testeur ayant tout terminé
CREATE OR REPLACE FUNCTION docs._trg_run_done() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; s docs.test_scenarios%ROWTYPE; cname text; r record; pending int;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status IN ('ASSIGNED','IN_PROGRESS') THEN RETURN NEW; END IF;
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = NEW.tester_id;
  SELECT * INTO s FROM docs.test_scenarios WHERE id_scenario = NEW.scenario_id;
  SELECT name INTO cname FROM docs.test_campaigns WHERE id_campaign = NEW.campaign_id;
  IF NEW.status IN ('FAILED','BLOCKED') THEN
    PERFORM docs._notify_admin('RUN_FAILED', jsonb_build_object('campaign', cname, 'campaignId', NEW.campaign_id,
      'tester', coalesce(t.full_name, t.email), 'scenario', s.code || ' · ' || s.title, 'priority', s.priority,
      'status', NEW.status, 'note', NEW.result_note, 'device', t.device_model));
  END IF;
  SELECT count(*) INTO pending FROM docs.test_runs
   WHERE tester_id = NEW.tester_id AND campaign_id = NEW.campaign_id AND status IN ('ASSIGNED','IN_PROGRESS');
  IF pending = 0 THEN
    SELECT count(*) FILTER (WHERE status='PASSED') AS p, count(*) FILTER (WHERE status='FAILED') AS f,
           count(*) FILTER (WHERE status='BLOCKED') AS b, count(*) FILTER (WHERE status='SKIPPED') AS s, count(*) AS n
      INTO r FROM docs.test_runs WHERE tester_id = NEW.tester_id AND campaign_id = NEW.campaign_id;
    PERFORM docs._notify_admin('TESTER_COMPLETED', jsonb_build_object('campaign', cname, 'campaignId', NEW.campaign_id,
      'tester', coalesce(t.full_name, t.email), 'passed', r.p, 'failed', r.f, 'blocked', r.b, 'skipped', r.s, 'total', r.n));
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_run_done ON docs.test_runs;
CREATE TRIGGER trg_run_done AFTER UPDATE OF status ON docs.test_runs
  FOR EACH ROW EXECUTE FUNCTION docs._trg_run_done();

-- Nouveau retour
CREATE OR REPLACE FUNCTION docs._trg_finding_new() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; cname text;
BEGIN
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = NEW.tester_id;
  SELECT name INTO cname FROM docs.test_campaigns WHERE id_campaign = NEW.campaign_id;
  PERFORM docs._notify_admin('FINDING_NEW', jsonb_build_object('campaign', cname, 'campaignId', NEW.campaign_id,
    'code', NEW.code, 'type', NEW.finding_type, 'severity', NEW.severity, 'title', NEW.title,
    'description', left(NEW.description_md, 600), 'tester', coalesce(t.full_name, t.email)));
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_finding_new ON docs.test_findings;
CREATE TRIGGER trg_finding_new AFTER INSERT ON docs.test_findings
  FOR EACH ROW EXECUTE FUNCTION docs._trg_finding_new();

-- Réponse d'un testeur dans une conversation
CREATE OR REPLACE FUNCTION docs._trg_finding_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE f docs.test_findings%ROWTYPE; t docs.test_testers%ROWTYPE;
BEGIN
  IF NEW.author_kind <> 'TESTER' THEN RETURN NEW; END IF;
  SELECT * INTO f FROM docs.test_findings WHERE id_finding = NEW.finding_id;
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = f.tester_id;
  PERFORM docs._notify_admin('FINDING_COMMENT', jsonb_build_object('campaignId', f.campaign_id,
    'code', f.code, 'title', f.title, 'message', left(NEW.content_md, 600), 'tester', coalesce(t.full_name, t.email)));
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_finding_comment ON docs.test_finding_comments;
CREATE TRIGGER trg_finding_comment AFTER INSERT ON docs.test_finding_comments
  FOR EACH ROW EXECUTE FUNCTION docs._trg_finding_comment();

NOTIFY pgrst, 'reload schema';
