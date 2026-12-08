-- ═══════════════════════════════════════════════════════════════════════
--  036 — Conversation par étape d'un test (admin ⇄ testeur)
--  L'équipe peut répondre au commentaire d'une étape (demander des détails,
--  faire corriger une procédure) ; le testeur est notifié par e-mail et peut
--  répondre depuis le portail ; l'équipe est notifiée à son tour.
--  Pré-requis : 001, 003, 005, 007, 013, 034.
--  Rollback : DROP TABLE docs.test_step_messages CASCADE; DROP FUNCTION admin.docs_test_step_*,
--             admin.portal_step_*, public.portal_step_*;  (la colonne message_id / le type STEP restent inoffensifs)
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS docs.test_step_messages (
  id_message     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id         uuid NOT NULL REFERENCES docs.test_runs(id_run) ON DELETE CASCADE,
  position       int  NOT NULL,
  author_kind    varchar(10) NOT NULL CHECK (author_kind IN ('ADMIN','TESTER')),
  author_user_id uuid REFERENCES public.users(id_user),
  content        text NOT NULL CHECK (length(btrim(content)) BETWEEN 1 AND 3000),
  read_at        timestamptz,                       -- lu par l'autre partie
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_test_step_messages ON docs.test_step_messages (run_id, position, created_at);
ALTER TABLE docs.test_step_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON docs.test_step_messages FROM PUBLIC, anon, authenticated;

-- Journal des e-mails : nouveau type STEP, rattaché au message
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'docs.test_notifications'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE docs.test_notifications DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE docs.test_notifications ADD CONSTRAINT test_notifications_kind_check CHECK (kind IN ('INVITE','REPLY','STEP'));
ALTER TABLE docs.test_notifications ADD COLUMN IF NOT EXISTS message_id uuid REFERENCES docs.test_step_messages(id_message) ON DELETE CASCADE;

-- ── Côté équipe ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION admin.docs_test_step_messages(p_admin_id uuid, p_run_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
BEGIN
  PERFORM admin.docs_tests_assert(p_admin_id, 'read');
  UPDATE docs.test_step_messages SET read_at = now() WHERE run_id = p_run_id AND author_kind = 'TESTER' AND read_at IS NULL;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id_message, 'position', m.position, 'authorKind', m.author_kind,
            'content', m.content, 'createdAt', m.created_at, 'readAt', m.read_at) ORDER BY m.created_at)
          FROM docs.test_step_messages m WHERE m.run_id = p_run_id), '[]'::jsonb);
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_test_step_message_send(p_admin_id uuid, p_run_id uuid, p_position int, p_content text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_actor uuid; v_id uuid; v_cs text;
BEGIN
  v_actor := admin.docs_tests_assert(p_admin_id, 'write');
  IF btrim(coalesce(p_content,'')) = '' THEN RAISE EXCEPTION 'Message vide' USING ERRCODE = '22000'; END IF;
  IF length(p_content) > 3000 THEN RAISE EXCEPTION 'Message trop long (3000 caractères max)' USING ERRCODE = '22000'; END IF;
  SELECT c.status INTO v_cs FROM docs.test_runs r JOIN docs.test_campaigns c ON c.id_campaign = r.campaign_id WHERE r.id_run = p_run_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test introuvable' USING ERRCODE = 'P0002'; END IF;
  IF v_cs = 'CANCELLED' THEN RAISE EXCEPTION 'La campagne est annulée' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM docs.test_run_steps WHERE run_id = p_run_id AND position = p_position) THEN
    RAISE EXCEPTION 'Étape introuvable' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO docs.test_step_messages (run_id, position, author_kind, author_user_id, content)
  VALUES (p_run_id, p_position, 'ADMIN', v_actor, btrim(p_content)) RETURNING id_message INTO v_id;
  RETURN jsonb_build_object('id', v_id);
END $fn$;

-- Prépare l'e-mail « l'équipe vous a écrit » (même contrat que docs_test_notify_prepare)
CREATE OR REPLACE FUNCTION admin.docs_test_notify_step_prepare(p_admin_id uuid, p_message_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_actor uuid; m docs.test_step_messages%ROWTYPE; r docs.test_runs%ROWTYPE; t docs.test_testers%ROWTYPE;
        c docs.test_campaigns%ROWTYPE; sc docs.test_scenarios%ROWTYPE; st docs.test_run_steps%ROWTYPE; v_id uuid;
BEGIN
  v_actor := admin.docs_tests_assert(p_admin_id, 'write');
  SELECT * INTO m FROM docs.test_step_messages WHERE id_message = p_message_id AND author_kind = 'ADMIN';
  IF NOT FOUND THEN RAISE EXCEPTION 'Message introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO r FROM docs.test_runs WHERE id_run = m.run_id;
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = r.tester_id;
  IF NOT FOUND OR t.email IS NULL THEN RAISE EXCEPTION 'Testeur introuvable' USING ERRCODE = 'P0002'; END IF;
  IF t.status IN ('REMOVED','DECLINED') THEN RETURN jsonb_build_object('skipped', 'tester_inactive'); END IF;
  SELECT * INTO c  FROM docs.test_campaigns WHERE id_campaign = r.campaign_id;
  IF c.status = 'CANCELLED' THEN RETURN jsonb_build_object('skipped', 'campaign_cancelled'); END IF;
  SELECT * INTO sc FROM docs.test_scenarios  WHERE id_scenario = r.scenario_id;
  SELECT * INTO st FROM docs.test_run_steps  WHERE run_id = m.run_id AND position = m.position;
  -- Anti-rafale : si un e-mail pour ce test est parti il y a moins d'une minute, le message reste visible dans le portail
  IF EXISTS (SELECT 1 FROM docs.test_notifications n JOIN docs.test_step_messages x ON x.id_message = n.message_id
              WHERE n.kind = 'STEP' AND x.run_id = m.run_id AND n.status IN ('PENDING','SENT') AND n.created_at > now() - interval '1 minute') THEN
    RETURN jsonb_build_object('skipped', 'throttled');
  END IF;
  INSERT INTO docs.test_notifications (kind, tester_id, message_id, created_by)
  VALUES ('STEP', t.id_tester, m.id_message, v_actor) RETURNING id_notification INTO v_id;
  RETURN jsonb_build_object('notificationId', v_id, 'kind', 'STEP', 'to', t.email, 'name', t.full_name, 'token', t.invite_token,
    'campaign', jsonb_build_object('code', c.code, 'name', c.name, 'status', c.status),
    'run', jsonb_build_object('id', r.id_run, 'scenarioCode', sc.code, 'scenarioTitle', sc.title),
    'step', jsonb_build_object('position', m.position, 'status', st.status, 'comment', left(st.comment, 400)),
    'message', left(m.content, 1200));
END $fn$;

-- ── Côté testeur (portail) ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION admin.portal_step_messages(p_token text, p_run_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE;
BEGIN
  t := admin._portal_tester(p_token);
  IF NOT EXISTS (SELECT 1 FROM docs.test_runs WHERE id_run = p_run_id AND tester_id = t.id_tester) THEN
    RAISE EXCEPTION 'Test introuvable' USING ERRCODE = 'P0002';
  END IF;
  UPDATE docs.test_step_messages SET read_at = now() WHERE run_id = p_run_id AND author_kind = 'ADMIN' AND read_at IS NULL;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id_message, 'position', m.position, 'authorKind', m.author_kind,
            'content', m.content, 'createdAt', m.created_at) ORDER BY m.created_at)
          FROM docs.test_step_messages m WHERE m.run_id = p_run_id), '[]'::jsonb);
END $fn$;

CREATE OR REPLACE FUNCTION admin.portal_step_reply(p_token text, p_run_id uuid, p_position int, p_content text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; v_cs text;
BEGIN
  t := admin._portal_tester(p_token);
  IF btrim(coalesce(p_content,'')) = '' THEN RAISE EXCEPTION 'Message vide' USING ERRCODE = '22000'; END IF;
  IF length(p_content) > 3000 THEN RAISE EXCEPTION 'Message trop long (3000 caractères max)' USING ERRCODE = '22000'; END IF;
  SELECT c.status INTO v_cs FROM docs.test_runs r JOIN docs.test_campaigns c ON c.id_campaign = r.campaign_id
   WHERE r.id_run = p_run_id AND r.tester_id = t.id_tester;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test introuvable' USING ERRCODE = 'P0002'; END IF;
  IF v_cs <> 'ACTIVE' THEN RAISE EXCEPTION 'La campagne n''est pas en cours' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM docs.test_run_steps WHERE run_id = p_run_id AND position = p_position) THEN
    RAISE EXCEPTION 'Étape introuvable' USING ERRCODE = 'P0002';
  END IF;
  IF (SELECT count(*) FROM docs.test_step_messages m JOIN docs.test_runs r ON r.id_run = m.run_id
       WHERE r.tester_id = t.id_tester AND m.author_kind = 'TESTER' AND m.created_at > now() - interval '10 minutes') >= 20 THEN
    RAISE EXCEPTION 'Trop de messages, réessayez dans quelques minutes' USING ERRCODE = '22023';
  END IF;
  INSERT INTO docs.test_step_messages (run_id, position, author_kind, content) VALUES (p_run_id, p_position, 'TESTER', btrim(p_content));
  UPDATE docs.test_testers SET last_seen_at = now() WHERE id_tester = t.id_tester;
  RETURN admin.portal_step_messages(p_token, p_run_id);
END $fn$;

-- L'équipe est prévenue (e-mail) quand un testeur répond
CREATE OR REPLACE FUNCTION docs._trg_step_message() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE r docs.test_runs%ROWTYPE; t docs.test_testers%ROWTYPE; sc docs.test_scenarios%ROWTYPE;
BEGIN
  IF NEW.author_kind <> 'TESTER' THEN RETURN NEW; END IF;
  SELECT * INTO r FROM docs.test_runs WHERE id_run = NEW.run_id;
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = r.tester_id;
  SELECT * INTO sc FROM docs.test_scenarios WHERE id_scenario = r.scenario_id;
  PERFORM docs._notify_admin('STEP_REPLY', jsonb_build_object('campaignId', r.campaign_id, 'code', sc.code, 'title', sc.title,
    'position', NEW.position, 'message', left(NEW.content, 600), 'tester', coalesce(t.full_name, t.email)));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_step_message ON docs.test_step_messages;
CREATE TRIGGER trg_step_message AFTER INSERT ON docs.test_step_messages FOR EACH ROW EXECUTE FUNCTION docs._trg_step_message();

-- Wrappers publics (portail)
CREATE OR REPLACE FUNCTION public.portal_step_messages(p_token text, p_run_id uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','public','pg_temp' AS $$ SELECT admin.portal_step_messages(p_token, p_run_id) $$;
CREATE OR REPLACE FUNCTION public.portal_step_reply(p_token text, p_run_id uuid, p_position int, p_content text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','public','pg_temp' AS $$ SELECT admin.portal_step_reply(p_token, p_run_id, p_position, p_content) $$;

-- Page d'accueil du portail : nombre de messages non lus par test
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1),
           'releases',  COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', r.platform, 'abi', r.abi, 'version', r.version, 'build', r.build,
                                   'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes) ORDER BY r.created_at DESC)
                           FROM docs.test_testers t
                           JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id
                           JOIN docs.app_releases r ON r.is_published AND r.version = c.app_build
                          WHERE t.invite_token = p_token), '[]'::jsonb),
           'feedbacks', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', f.kind, 'doneCount', f.done_count))
                           FROM docs.test_feedback f JOIN docs.test_testers t ON t.id_tester = f.tester_id
                          WHERE t.invite_token = p_token), '[]'::jsonb),
           'stepUnread', COALESCE((SELECT jsonb_object_agg(x.run_id, x.n) FROM (
                           SELECT m.run_id, count(*) AS n FROM docs.test_step_messages m
                             JOIN docs.test_runs r ON r.id_run = m.run_id
                             JOIN docs.test_testers t ON t.id_tester = r.tester_id
                            WHERE t.invite_token = p_token AND m.author_kind = 'ADMIN' AND m.read_at IS NULL GROUP BY m.run_id) x), '{}'::jsonb))
$$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'admin' AND p.proname IN ('docs_test_step_messages','docs_test_step_message_send','docs_test_notify_step_prepare') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.sig);
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE (n.nspname = 'admin' AND p.proname IN ('portal_step_messages','portal_step_reply'))
               OR (n.nspname = 'public' AND p.proname IN ('portal_step_messages','portal_step_reply','portal_open')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', f.sig);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
