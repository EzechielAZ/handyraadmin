-- 024 — Onboarding : un seul métier + sous-catégorie. category_id = sous-catégorie (parent_id non NULL), utilisée pour le profil artisan.
BEGIN;
ALTER TABLE docs.onb_candidates ADD COLUMN IF NOT EXISTS category_id uuid;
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
    'data', jsonb_build_object('fullName', c.full_name, 'phone', c.phone, 'email', c.email, 'city', c.city, 'zone', c.zone, 'trades', c.trades, 'categoryId', c.category_id,
      'experienceYears', c.experience_years, 'ifu', c.ifu_number, 'idDocType', c.id_doc_type, 'idDocFrontUrl', c.id_doc_front_url, 'idDocBackUrl', c.id_doc_back_url,
      'photoUrl', c.photo_url, 'consent', c.consent),
    'categories', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id_category, 'name', p.name, 'children', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', k.id_category, 'name', k.name) ORDER BY k.name) FROM public.categories k WHERE k.parent_id = p.id_category AND k.is_active = true), '[]'::jsonb)) ORDER BY p.name) FROM public.categories p WHERE p.is_active = true AND p.parent_id IS NULL), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.onb_portal_save(p_token text, p_data jsonb, p_submit boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE c docs.onb_candidates%ROWTYPE;
BEGIN
  c := docs._onb_by_token(p_token);
  IF c.stage NOT IN ('LEAD','CONTACTED','INVITED','IN_PROGRESS','CHANGES_REQUESTED') THEN RAISE EXCEPTION 'Dossier non modifiable' USING ERRCODE = '22023'; END IF;
  IF p_submit AND (coalesce(p_data->>'fullName','') = '' OR coalesce(p_data->>'phone','') = '' OR coalesce(p_data->>'email','') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR coalesce(p_data->>'ifu','') !~ '^[0-9]{14}$' OR coalesce(p_data->>'idDocType','') = ''
      OR coalesce(p_data->>'idDocFrontUrl','') = '' OR coalesce(p_data->>'photoUrl','') = '' OR (p_data->>'consent')::boolean IS NOT TRUE
      OR coalesce(p_data->>'categoryId','') = '' OR NOT EXISTS (SELECT 1 FROM public.categories WHERE id_category = (p_data->>'categoryId')::uuid AND parent_id IS NOT NULL AND is_active)) THEN
    RAISE EXCEPTION 'Dossier incomplet' USING ERRCODE = '22023';
  END IF;
  UPDATE docs.onb_candidates SET
    full_name = coalesce(nullif(trim(p_data->>'fullName'),''), full_name), phone = nullif(trim(p_data->>'phone'),''), email = nullif(lower(trim(p_data->>'email')),''),
    city = nullif(trim(p_data->>'city'),''), zone = nullif(trim(p_data->>'zone'),''),
    category_id = nullif(p_data->>'categoryId','')::uuid, trades = COALESCE((SELECT ARRAY[pp.name::text, k.name::text] FROM public.categories k JOIN public.categories pp ON pp.id_category = k.parent_id WHERE k.id_category = nullif(p_data->>'categoryId','')::uuid AND k.is_active), '{}'), experience_years = nullif(p_data->>'experienceYears','')::int, ifu_number = nullif(regexp_replace(coalesce(p_data->>'ifu',''),'\D','','g'),''),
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
  UPDATE docs.onb_candidates SET category_id = nullif(p_data->>'categoryId','')::uuid, trades = COALESCE((SELECT ARRAY[pp.name::text, k.name::text] FROM public.categories k JOIN public.categories pp ON pp.id_category = k.parent_id WHERE k.id_category = nullif(p_data->>'categoryId','')::uuid AND k.is_active), '{}') WHERE id_candidate = v_id;
  RETURN jsonb_build_object('id', v_id);
END $fn$;

CREATE OR REPLACE FUNCTION admin.onb_provision(p_id uuid, p_auth_id uuid, p_admin uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE c docs.onb_candidates%ROWTYPE; v_user uuid; v_cat uuid; v_sub uuid;
BEGIN
  SELECT * INTO c FROM docs.onb_candidates WHERE id_candidate = p_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidat introuvable'; END IF;
  SELECT id_user INTO v_user FROM public.users WHERE auth_id = p_auth_id;
  IF v_user IS NULL THEN RAISE EXCEPTION 'Le compte applicatif n''a pas été créé par le trigger d''inscription'; END IF;

  IF EXISTS (SELECT 1 FROM public.artisan_profiles WHERE id_artisan = v_user) THEN
    UPDATE docs.onb_candidates SET user_id = v_user, updated_at = now() WHERE id_candidate = p_id;
    RETURN jsonb_build_object('status', 'EXISTS', 'userId', v_user);
  END IF;

  v_cat := c.category_id;
  IF v_cat IS NULL OR NOT EXISTS (SELECT 1 FROM public.categories WHERE id_category = v_cat AND parent_id IS NOT NULL) THEN RAISE EXCEPTION 'Sous-catégorie du candidat manquante'; END IF;
  IF c.ifu_number IS NULL OR c.ifu_number !~ '^[0-9]{14}$' THEN RAISE EXCEPTION 'IFU manquant ou invalide (14 chiffres)'; END IF;

  BEGIN
    INSERT INTO public.artisan_profiles (id_artisan, category_id, ifu_number, experience_years, nfc_tag_id)
    VALUES (v_user, v_cat, c.ifu_number, coalesce(c.experience_years, 0), 'PENDING-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)));
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Cet IFU est déjà utilisé par un autre artisan';
  END;

  INSERT INTO public.kyc_submissions (artisan_id, status, identity_doc_type, ifu_number, submitted_at)
  VALUES (v_user, 'SUBMITTED', c.id_doc_type, c.ifu_number, coalesce(c.submitted_at, now())) RETURNING id_submission INTO v_sub;

  INSERT INTO public.kyc_documents (submission_id, artisan_id, doc_type, file_url, review_status)
  SELECT v_sub, v_user, d.t, d.u, 'PENDING' FROM (VALUES
    ('IDENTITY_FRONT', c.id_doc_front_url), ('IDENTITY_BACK', c.id_doc_back_url), ('SELFIE_WITH_ID', c.photo_url)) AS d(t, u)
   WHERE d.u IS NOT NULL;

  UPDATE public.kyc_submissions SET status = 'APPROVED', reviewed_at = now(), reviewed_by = p_admin, updated_at = now() WHERE id_submission = v_sub;
  UPDATE public.kyc_documents SET review_status = 'ACCEPTED' WHERE submission_id = v_sub;
  UPDATE public.artisan_profiles SET kyc_status = 'VALIDATED', updated_at = now() WHERE id_artisan = v_user;

  BEGIN PERFORM admin.log_action(p_admin, 'KYC_APPROVE', 'artisan', v_user, NULL, jsonb_build_object('status', 'VALIDATED', 'source', 'ONBOARDING'), NULL, NULL);
  EXCEPTION WHEN OTHERS THEN NULL; END;

  UPDATE docs.onb_candidates SET user_id = v_user, stage = 'ACTIVE', activated_at = now(), updated_at = now() WHERE id_candidate = p_id;
  PERFORM docs._onb_log(p_id, 'ACTIVATED', 'APPROVED', 'ACTIVE', 'Compte artisan créé, KYC validé', p_admin);
  RETURN jsonb_build_object('status', 'CREATED', 'userId', v_user);
END $fn$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['public.onb_portal_open(text)','public.onb_portal_save(text,jsonb,boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', f);
  END LOOP;
  REVOKE ALL ON FUNCTION admin.docs_onb_upsert(uuid,uuid,jsonb) FROM PUBLIC;
  GRANT EXECUTE ON FUNCTION admin.docs_onb_upsert(uuid,uuid,jsonb) TO authenticated, service_role;
  REVOKE ALL ON FUNCTION admin.onb_provision(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION admin.onb_provision(uuid,uuid,uuid) TO service_role;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
