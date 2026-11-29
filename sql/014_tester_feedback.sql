-- 014 — Avis généraux des testeurs (intermédiaires et final)
BEGIN;
CREATE TABLE IF NOT EXISTS docs.test_feedback (
  id_feedback  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  uuid NOT NULL REFERENCES docs.test_campaigns(id_campaign) ON DELETE CASCADE,
  tester_id    uuid NOT NULL REFERENCES docs.test_testers(id_tester) ON DELETE CASCADE,
  kind         varchar(12) NOT NULL CHECK (kind IN ('INTERMEDIATE','FINAL')),
  done_count   integer NOT NULL DEFAULT 0,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  liked        text, improve text, suggestions text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_test_feedback_campaign ON docs.test_feedback (campaign_id, created_at DESC);
REVOKE ALL ON docs.test_feedback FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION admin.portal_feedback_submit(p_token text, p_kind text, p_done int, p_rating int, p_liked text, p_improve text, p_suggestions text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE;
BEGIN
  t := admin._portal_tester(p_token);
  IF p_kind NOT IN ('INTERMEDIATE','FINAL') OR p_rating NOT BETWEEN 1 AND 5 THEN RAISE EXCEPTION 'Avis invalide'; END IF;
  INSERT INTO docs.test_feedback (campaign_id, tester_id, kind, done_count, rating, liked, improve, suggestions)
  VALUES (t.campaign_id, t.id_tester, p_kind, greatest(coalesce(p_done,0),0), p_rating,
          nullif(left(btrim(coalesce(p_liked,'')),2000),''), nullif(left(btrim(coalesce(p_improve,'')),2000),''),
          nullif(left(btrim(coalesce(p_suggestions,'')),2000),''));
  RETURN jsonb_build_object('ok', true);
END $fn$;
CREATE OR REPLACE FUNCTION public.portal_feedback_submit(p_token text, p_kind text, p_done int, p_rating int, p_liked text, p_improve text, p_suggestions text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$ SELECT admin.portal_feedback_submit(p_token, p_kind, p_done, p_rating, p_liked, p_improve, p_suggestions) $$;
GRANT EXECUTE ON FUNCTION public.portal_feedback_submit(text,text,int,int,text,text,text) TO anon, authenticated, service_role;

-- portal_open : ajoute la liste des avis déjà donnés
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1),
           'releases',  COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', r.platform, 'version', r.version, 'build', r.build,
                                   'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes) ORDER BY r.created_at DESC)
                           FROM docs.test_testers t
                           JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id
                           JOIN docs.app_releases r ON r.is_published AND r.version = c.app_build
                          WHERE t.invite_token = p_token), '[]'::jsonb),
           'feedbacks', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', f.kind, 'doneCount', f.done_count))
                           FROM docs.test_feedback f JOIN docs.test_testers t ON t.id_tester = f.tester_id
                          WHERE t.invite_token = p_token), '[]'::jsonb))
$$;
GRANT EXECUTE ON FUNCTION public.portal_open(text,jsonb) TO anon, authenticated, service_role;

-- Dashboard : liste des avis d'une campagne
CREATE OR REPLACE FUNCTION admin.docs_test_feedback_list(p_admin_id uuid, p_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
BEGIN
  PERFORM admin.docs_tests_assert(p_admin_id, 'read');
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id', f.id_feedback, 'kind', f.kind, 'doneCount', f.done_count, 'rating', f.rating,
           'liked', f.liked, 'improve', f.improve, 'suggestions', f.suggestions, 'createdAt', f.created_at,
           'tester', coalesce(t.full_name, t.email), 'device', t.device_model) ORDER BY f.created_at DESC)
    FROM docs.test_feedback f JOIN docs.test_testers t ON t.id_tester = f.tester_id WHERE f.campaign_id = p_campaign_id), '[]'::jsonb);
END $fn$;
GRANT EXECUTE ON FUNCTION admin.docs_test_feedback_list(uuid,uuid) TO authenticated, service_role;

-- E-mail à l'équipe
CREATE OR REPLACE FUNCTION docs._trg_feedback_new() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; cname text;
BEGIN
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = NEW.tester_id;
  SELECT name INTO cname FROM docs.test_campaigns WHERE id_campaign = NEW.campaign_id;
  PERFORM docs._notify_admin('FEEDBACK_NEW', jsonb_build_object('campaign', cname, 'campaignId', NEW.campaign_id,
    'tester', coalesce(t.full_name, t.email), 'kindLabel', CASE NEW.kind WHEN 'FINAL' THEN 'final' ELSE 'intermédiaire' END,
    'rating', NEW.rating, 'doneCount', NEW.done_count, 'liked', NEW.liked, 'improve', NEW.improve, 'suggestions', NEW.suggestions));
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_feedback_new ON docs.test_feedback;
CREATE TRIGGER trg_feedback_new AFTER INSERT ON docs.test_feedback FOR EACH ROW EXECUTE FUNCTION docs._trg_feedback_new();
NOTIFY pgrst, 'reload schema';
COMMIT;
