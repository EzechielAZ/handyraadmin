-- ═══════════════════════════════════════════════════════════════════════
--  021 — Onboarding des artisans : pipeline de recrutement + dossier (lien) + validation
--  Étapes : LEAD → CONTACTED → INVITED → IN_PROGRESS → SUBMITTED → (CHANGES_REQUESTED) → APPROVED → ACTIVE | REJECTED
--  Schéma privé `docs` ; admin.docs_onb_* (dashboard, via adminRpc) ; public.onb_portal_* (lien candidat, anon).
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS docs.onb_candidates (
  id_candidate   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_token   text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  full_name      text NOT NULL,
  phone          text,
  email          text,
  city           text,
  zone           text,
  trades         text[] NOT NULL DEFAULT '{}',
  experience_years int,
  source         text,
  notes          text,
  stage          text NOT NULL DEFAULT 'LEAD' CHECK (stage IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','SUBMITTED','CHANGES_REQUESTED','APPROVED','ACTIVE','REJECTED')),
  id_doc_type    text CHECK (id_doc_type IN ('CNI','PASSPORT','PERMIS','AUTRE')),
  id_doc_front_url text,
  id_doc_back_url  text,
  photo_url      text,
  consent        boolean NOT NULL DEFAULT false,
  changes_requested text,
  decision_reason text,
  submitted_at   timestamptz,
  reviewed_by    uuid,
  reviewed_at    timestamptz,
  user_id        uuid,
  activated_at   timestamptz,
  last_seen_at   timestamptz,
  created_by     uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz
);
CREATE INDEX IF NOT EXISTS idx_onb_stage ON docs.onb_candidates (stage) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS docs.onb_events (
  id_event     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL REFERENCES docs.onb_candidates(id_candidate) ON DELETE CASCADE,
  kind         text NOT NULL,
  from_stage   text, to_stage text, note text, actor uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_onb_events_c ON docs.onb_events (candidate_id, created_at DESC);
REVOKE ALL ON docs.onb_candidates, docs.onb_events FROM PUBLIC, anon, authenticated;

-- Compte applicatif correspondant (e-mail ou 8 derniers chiffres du téléphone)
CREATE OR REPLACE FUNCTION docs._onb_match_user(p_email text, p_phone text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
  SELECT u.id_user FROM public.users u
   WHERE upper(u.user_role::text) = 'ARTISAN'
     AND ( (p_email IS NOT NULL AND p_email <> '' AND lower(u.email) = lower(p_email))
        OR (length(regexp_replace(coalesce(p_phone,''),'\D','','g')) >= 8
            AND right(regexp_replace(coalesce(u.phone_number,''),'\D','','g'), 8) = right(regexp_replace(p_phone,'\D','','g'), 8)) )
   LIMIT 1
$$;

CREATE OR REPLACE FUNCTION docs._onb_log(p_id uuid, p_kind text, p_from text, p_to text, p_note text, p_actor uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'docs','pg_temp' AS $$
  INSERT INTO docs.onb_events (candidate_id, kind, from_stage, to_stage, note, actor) VALUES (p_id, p_kind, p_from, p_to, p_note, p_actor)
$$;

-- Activation : lie le compte applicatif et valide son KYC (si le compte existe déjà)
CREATE OR REPLACE FUNCTION docs._onb_activate(p_id uuid, p_actor uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE; v_uid uuid; v_n int := 0;
BEGIN
  SELECT * INTO c FROM docs.onb_candidates WHERE id_candidate = p_id;
  v_uid := docs._onb_match_user(c.email, c.phone);
  IF v_uid IS NULL THEN RETURN 'NO_ACCOUNT'; END IF;
  BEGIN UPDATE public.artisan_profiles SET kyc_status = 'VALIDATED', updated_at = now() WHERE id_artisan = v_uid; GET DIAGNOSTICS v_n = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN v_n := 0; END;
  IF v_n = 0 THEN
    BEGIN UPDATE public.artisan_profiles SET kyc_status = 'VALIDATED', updated_at = now() WHERE user_id = v_uid; GET DIAGNOSTICS v_n = ROW_COUNT;
    EXCEPTION WHEN OTHERS THEN v_n := 0; END;
  END IF;
  UPDATE docs.onb_candidates SET user_id = v_uid, stage = CASE WHEN v_n > 0 THEN 'ACTIVE' ELSE stage END,
         activated_at = CASE WHEN v_n > 0 THEN now() ELSE activated_at END, updated_at = now() WHERE id_candidate = p_id;
  IF v_n > 0 THEN PERFORM docs._onb_log(p_id, 'ACTIVATED', 'APPROVED', 'ACTIVE', 'Compte activé (KYC validé)', p_actor); RETURN 'DONE'; END IF;
  RETURN 'LINKED_NOT_ACTIVATED';
END $$;

-- ── Admin ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION admin.docs_onb_list(p_admin_id uuid, p_search text DEFAULT NULL, p_stage text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM admin.docs_assert_admin(p_admin_id);
  SELECT jsonb_build_object(
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.updated_at DESC) FROM (
        SELECT id_candidate, full_name, phone, email, city, zone, trades, stage, source, submitted_at, updated_at, created_at,
               (photo_url IS NOT NULL) AS has_photo, (id_doc_front_url IS NOT NULL) AS has_doc, last_seen_at, user_id
          FROM docs.onb_candidates
         WHERE deleted_at IS NULL AND (p_stage IS NULL OR stage = p_stage)
           AND (p_search IS NULL OR p_search = '' OR full_name ILIKE '%'||p_search||'%' OR phone ILIKE '%'||p_search||'%' OR email ILIKE '%'||p_search||'%' OR city ILIKE '%'||p_search||'%')
         LIMIT 500) q), '[]'::jsonb),
    'stats', COALESCE((SELECT jsonb_object_agg(stage, n) FROM (SELECT stage, count(*) n FROM docs.onb_candidates WHERE deleted_at IS NULL GROUP BY stage) s), '{}'::jsonb)
  ) INTO v;
  RETURN v;
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_onb_get(p_admin_id uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE c docs.onb_candidates%ROWTYPE; v_uid uuid;
BEGIN
  PERFORM admin.docs_assert_admin(p_admin_id);
  SELECT * INTO c FROM docs.onb_candidates WHERE id_candidate = p_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidat introuvable' USING ERRCODE = 'P0002'; END IF;
  v_uid := COALESCE(c.user_id, docs._onb_match_user(c.email, c.phone));
  RETURN to_jsonb(c) || jsonb_build_object(
    'appAccount', (SELECT jsonb_build_object('id', u.id_user, 'name', u.full_name, 'email', u.email, 'phone', u.phone_number) FROM public.users u WHERE u.id_user = v_uid),
    'events', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC) FROM (
        SELECT e.kind, e.from_stage, e.to_stage, e.note, e.created_at, u.full_name AS actor_name
          FROM docs.onb_events e LEFT JOIN public.users u ON u.id_user = e.actor WHERE e.candidate_id = c.id_candidate LIMIT 100) e), '[]'::jsonb));
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_onb_upsert(p_admin_id uuid, p_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid; v_id uuid := p_id;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  IF coalesce(trim(p_data->>'fullName'), '') = '' THEN RAISE EXCEPTION 'Le nom est obligatoire' USING ERRCODE = '22023'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO docs.onb_candidates (full_name, phone, email, city, zone, trades, experience_years, source, notes, created_by)
    VALUES (trim(p_data->>'fullName'), nullif(trim(p_data->>'phone'),''), nullif(lower(trim(p_data->>'email')),''), nullif(trim(p_data->>'city'),''),
            nullif(trim(p_data->>'zone'),''), COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'),
            nullif(p_data->>'experienceYears','')::int, nullif(trim(p_data->>'source'),''), nullif(trim(p_data->>'notes'),''), v_admin)
    RETURNING id_candidate INTO v_id;
    PERFORM docs._onb_log(v_id, 'CREATED', NULL, 'LEAD', NULL, v_admin);
  ELSE
    UPDATE docs.onb_candidates SET full_name = trim(p_data->>'fullName'), phone = nullif(trim(p_data->>'phone'),''), email = nullif(lower(trim(p_data->>'email')),''),
      city = nullif(trim(p_data->>'city'),''), zone = nullif(trim(p_data->>'zone'),''), trades = COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'),
      experience_years = nullif(p_data->>'experienceYears','')::int, source = nullif(trim(p_data->>'source'),''), notes = nullif(trim(p_data->>'notes'),''), updated_at = now()
     WHERE id_candidate = v_id AND deleted_at IS NULL;
  END IF;
  RETURN jsonb_build_object('id', v_id);
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_onb_move(p_admin_id uuid, p_id uuid, p_stage text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid; v_from text;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  SELECT stage INTO v_from FROM docs.onb_candidates WHERE id_candidate = p_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidat introuvable' USING ERRCODE = 'P0002'; END IF;
  UPDATE docs.onb_candidates SET stage = p_stage, updated_at = now() WHERE id_candidate = p_id;
  PERFORM docs._onb_log(p_id, 'MOVED', v_from, p_stage, p_note, v_admin);
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- Décision : APPROVE (→ activation automatique si le compte existe) | CHANGES (corrections demandées) | REJECT
CREATE OR REPLACE FUNCTION admin.docs_onb_review(p_admin_id uuid, p_id uuid, p_decision text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid; v_from text; v_to text; v_act text := NULL;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  SELECT stage INTO v_from FROM docs.onb_candidates WHERE id_candidate = p_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidat introuvable' USING ERRCODE = 'P0002'; END IF;
  IF p_decision IN ('REJECT','CHANGES') AND coalesce(trim(p_note),'') = '' THEN RAISE EXCEPTION 'Un motif est requis' USING ERRCODE = '22023'; END IF;
  v_to := CASE p_decision WHEN 'APPROVE' THEN 'APPROVED' WHEN 'REJECT' THEN 'REJECTED' WHEN 'CHANGES' THEN 'CHANGES_REQUESTED' END;
  IF v_to IS NULL THEN RAISE EXCEPTION 'Décision invalide' USING ERRCODE = '22023'; END IF;
  UPDATE docs.onb_candidates SET stage = v_to, reviewed_by = v_admin, reviewed_at = now(), updated_at = now(),
         decision_reason = CASE WHEN p_decision = 'REJECT' THEN p_note ELSE decision_reason END,
         changes_requested = CASE WHEN p_decision = 'CHANGES' THEN p_note WHEN p_decision = 'APPROVE' THEN NULL ELSE changes_requested END
   WHERE id_candidate = p_id;
  PERFORM docs._onb_log(p_id, p_decision, v_from, v_to, p_note, v_admin);
  IF p_decision = 'APPROVE' THEN v_act := docs._onb_activate(p_id, v_admin); END IF;
  RETURN jsonb_build_object('stage', v_to, 'activation', v_act);
END $fn$;

-- Réessaie l'activation (ex. le candidat s'est inscrit dans l'app depuis)
CREATE OR REPLACE FUNCTION admin.docs_onb_activate(p_admin_id uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  RETURN jsonb_build_object('activation', docs._onb_activate(p_id, v_admin));
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_onb_delete(p_admin_id uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
BEGIN
  PERFORM admin.docs_assert_admin(p_admin_id);
  UPDATE docs.onb_candidates SET deleted_at = now() WHERE id_candidate = p_id;
  RETURN jsonb_build_object('ok', true);
END $fn$;

-- ── Portail candidat (anon, par jeton) ──────────────────────────────────
CREATE OR REPLACE FUNCTION docs._onb_by_token(p_token text) RETURNS docs.onb_candidates
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  SELECT * INTO c FROM docs.onb_candidates WHERE invite_token = p_token AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lien invalide ou expiré' USING ERRCODE = '28000'; END IF;
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.onb_portal_open(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  c := docs._onb_by_token(p_token);
  UPDATE docs.onb_candidates SET last_seen_at = now(),
         stage = CASE WHEN stage IN ('LEAD','CONTACTED','INVITED') THEN 'IN_PROGRESS' ELSE stage END,
         updated_at = CASE WHEN stage IN ('LEAD','CONTACTED','INVITED') THEN now() ELSE updated_at END
   WHERE id_candidate = c.id_candidate;
  IF c.stage IN ('LEAD','CONTACTED','INVITED') THEN PERFORM docs._onb_log(c.id_candidate, 'OPENED', c.stage, 'IN_PROGRESS', NULL, NULL); END IF;
  RETURN jsonb_build_object(
    'stage', CASE WHEN c.stage IN ('LEAD','CONTACTED','INVITED') THEN 'IN_PROGRESS' ELSE c.stage END,
    'editable', c.stage IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','CHANGES_REQUESTED'),
    'changesRequested', c.changes_requested,
    'data', jsonb_build_object('fullName', c.full_name, 'phone', c.phone, 'email', c.email, 'city', c.city, 'zone', c.zone, 'trades', c.trades,
      'experienceYears', c.experience_years, 'idDocType', c.id_doc_type, 'idDocFrontUrl', c.id_doc_front_url, 'idDocBackUrl', c.id_doc_back_url,
      'photoUrl', c.photo_url, 'consent', c.consent),
    'categories', COALESCE((SELECT jsonb_agg(name ORDER BY name) FROM public.categories WHERE is_active = true AND parent_id IS NULL), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.onb_portal_save(p_token text, p_data jsonb, p_submit boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  c := docs._onb_by_token(p_token);
  IF c.stage NOT IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','CHANGES_REQUESTED') THEN RAISE EXCEPTION 'Dossier non modifiable' USING ERRCODE = '22023'; END IF;
  IF p_submit AND (coalesce(p_data->>'fullName','') = '' OR coalesce(p_data->>'phone','') = '' OR coalesce(p_data->>'idDocType','') = ''
      OR coalesce(p_data->>'idDocFrontUrl','') = '' OR coalesce(p_data->>'photoUrl','') = '' OR (p_data->>'consent')::boolean IS NOT TRUE
      OR jsonb_array_length(COALESCE(p_data->'trades','[]'::jsonb)) = 0) THEN
    RAISE EXCEPTION 'Dossier incomplet' USING ERRCODE = '22023';
  END IF;
  UPDATE docs.onb_candidates SET
    full_name = coalesce(nullif(trim(p_data->>'fullName'),''), full_name), phone = nullif(trim(p_data->>'phone'),''), email = nullif(lower(trim(p_data->>'email')),''),
    city = nullif(trim(p_data->>'city'),''), zone = nullif(trim(p_data->>'zone'),''),
    trades = COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'), experience_years = nullif(p_data->>'experienceYears','')::int,
    id_doc_type = nullif(p_data->>'idDocType',''), id_doc_front_url = nullif(p_data->>'idDocFrontUrl',''), id_doc_back_url = nullif(p_data->>'idDocBackUrl',''),
    photo_url = nullif(p_data->>'photoUrl',''), consent = coalesce((p_data->>'consent')::boolean, false),
    stage = CASE WHEN p_submit THEN 'SUBMITTED' WHEN stage IN ('LEAD','CONTACTED','INVITED') THEN 'IN_PROGRESS' ELSE stage END,
    submitted_at = CASE WHEN p_submit THEN now() ELSE submitted_at END, updated_at = now()
   WHERE id_candidate = c.id_candidate;
  IF p_submit THEN PERFORM docs._onb_log(c.id_candidate, 'SUBMITTED', c.stage, 'SUBMITTED', NULL, NULL); END IF;
  RETURN jsonb_build_object('ok', true, 'submitted', p_submit);
END $$;

-- Contrôle du jeton pour l'envoi d'images (Edge Function portal-upload-url)
CREATE OR REPLACE FUNCTION admin.onb_upload_check(p_token text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'docs','admin','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  c := docs._onb_by_token(p_token);
  IF c.stage NOT IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','CHANGES_REQUESTED') THEN RAISE EXCEPTION 'Dossier non modifiable' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('candidateId', c.id_candidate);
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.onb_portal_open(text)','public.onb_portal_save(text,jsonb,boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['admin.docs_onb_list(uuid,text,text)','admin.docs_onb_get(uuid,uuid)','admin.docs_onb_upsert(uuid,uuid,jsonb)',
      'admin.docs_onb_move(uuid,uuid,text,text)','admin.docs_onb_review(uuid,uuid,text,text)','admin.docs_onb_activate(uuid,uuid)','admin.docs_onb_delete(uuid,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
  REVOKE ALL ON FUNCTION admin.onb_upload_check(text) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION admin.onb_upload_check(text) TO service_role;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
