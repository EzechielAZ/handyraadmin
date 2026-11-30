-- 022 — Onboarding : numéro IFU (14 chiffres), requis pour créer le profil artisan.
BEGIN;
ALTER TABLE docs.onb_candidates ADD COLUMN IF NOT EXISTS ifu_number text;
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
      'experienceYears', c.experience_years, 'ifu', c.ifu_number, 'idDocType', c.id_doc_type, 'idDocFrontUrl', c.id_doc_front_url, 'idDocBackUrl', c.id_doc_back_url,
      'photoUrl', c.photo_url, 'consent', c.consent),
    'categories', COALESCE((SELECT jsonb_agg(name ORDER BY name) FROM public.categories WHERE is_active = true AND parent_id IS NULL), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.onb_portal_save(p_token text, p_data jsonb, p_submit boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  c := docs._onb_by_token(p_token);
  IF c.stage NOT IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','CHANGES_REQUESTED') THEN RAISE EXCEPTION 'Dossier non modifiable' USING ERRCODE = '22023'; END IF;
  IF p_submit AND (coalesce(p_data->>'fullName','') = '' OR coalesce(p_data->>'phone','') = '' OR coalesce(p_data->>'email','') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR coalesce(p_data->>'ifu','') !~ '^[0-9]{14}$' OR coalesce(p_data->>'idDocType','') = ''
      OR coalesce(p_data->>'idDocFrontUrl','') = '' OR coalesce(p_data->>'photoUrl','') = '' OR (p_data->>'consent')::boolean IS NOT TRUE
      OR jsonb_array_length(COALESCE(p_data->'trades','[]'::jsonb)) = 0) THEN
    RAISE EXCEPTION 'Dossier incomplet' USING ERRCODE = '22023';
  END IF;
  UPDATE docs.onb_candidates SET
    full_name = coalesce(nullif(trim(p_data->>'fullName'),''), full_name), phone = nullif(trim(p_data->>'phone'),''), email = nullif(lower(trim(p_data->>'email')),''),
    city = nullif(trim(p_data->>'city'),''), zone = nullif(trim(p_data->>'zone'),''),
    trades = COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'), experience_years = nullif(p_data->>'experienceYears','')::int, ifu_number = nullif(regexp_replace(coalesce(p_data->>'ifu',''),'\D','','g'),''),
    id_doc_type = nullif(p_data->>'idDocType',''), id_doc_front_url = nullif(p_data->>'idDocFrontUrl',''), id_doc_back_url = nullif(p_data->>'idDocBackUrl',''),
    photo_url = nullif(p_data->>'photoUrl',''), consent = coalesce((p_data->>'consent')::boolean, false),
    stage = CASE WHEN p_submit THEN 'SUBMITTED' WHEN stage IN ('LEAD','CONTACTED','INVITED') THEN 'IN_PROGRESS' ELSE stage END,
    submitted_at = CASE WHEN p_submit THEN now() ELSE submitted_at END, updated_at = now()
   WHERE id_candidate = c.id_candidate;
  IF p_submit THEN PERFORM docs._onb_log(c.id_candidate, 'SUBMITTED', c.stage, 'SUBMITTED', NULL, NULL); END IF;
  RETURN jsonb_build_object('ok', true, 'submitted', p_submit);
END $$;

CREATE OR REPLACE FUNCTION admin.docs_onb_upsert(p_admin_id uuid, p_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid; v_id uuid := p_id;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  IF coalesce(trim(p_data->>'fullName'), '') = '' THEN RAISE EXCEPTION 'Le nom est obligatoire' USING ERRCODE = '22023'; END IF;
  IF v_id IS NULL THEN
    INSERT INTO docs.onb_candidates (full_name, phone, email, city, zone, trades, experience_years, ifu_number, source, notes, created_by)
    VALUES (trim(p_data->>'fullName'), nullif(trim(p_data->>'phone'),''), nullif(lower(trim(p_data->>'email')),''), nullif(trim(p_data->>'city'),''),
            nullif(trim(p_data->>'zone'),''), COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'),
            nullif(p_data->>'experienceYears','')::int, nullif(regexp_replace(coalesce(p_data->>'ifu',''),'\D','','g'),''), nullif(trim(p_data->>'source'),''), nullif(trim(p_data->>'notes'),''), v_admin)
    RETURNING id_candidate INTO v_id;
    PERFORM docs._onb_log(v_id, 'CREATED', NULL, 'LEAD', NULL, v_admin);
  ELSE
    UPDATE docs.onb_candidates SET full_name = trim(p_data->>'fullName'), phone = nullif(trim(p_data->>'phone'),''), email = nullif(lower(trim(p_data->>'email')),''),
      city = nullif(trim(p_data->>'city'),''), zone = nullif(trim(p_data->>'zone'),''), trades = COALESCE(ARRAY(SELECT jsonb_array_elements_text(p_data->'trades')), '{}'),
      experience_years = nullif(p_data->>'experienceYears','')::int, ifu_number = nullif(regexp_replace(coalesce(p_data->>'ifu',''),'\D','','g'),''), source = nullif(trim(p_data->>'source'),''), notes = nullif(trim(p_data->>'notes'),''), updated_at = now()
     WHERE id_candidate = v_id AND deleted_at IS NULL;
  END IF;
  RETURN jsonb_build_object('id', v_id);
END $fn$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.onb_portal_open(text)','public.onb_portal_save(text,jsonb,boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', f);
  END LOOP;
  REVOKE ALL ON FUNCTION admin.docs_onb_upsert(uuid,uuid,jsonb) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION admin.docs_onb_upsert(uuid,uuid,jsonb) TO authenticated, service_role;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
