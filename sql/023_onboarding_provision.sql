-- 023 — Onboarding : création du compte artisan à l'approbation (compte de connexion + profil + dossier KYC validé).
-- Pré-requis : 021, 022. La création du compte de connexion est faite par l'Edge Function `onboarding-create-account`.
BEGIN;

-- Types de pièce alignés sur le KYC de l'app (CIP / CIN / PASSPORT)
ALTER TABLE docs.onb_candidates DROP CONSTRAINT IF EXISTS onb_candidates_id_doc_type_check;
UPDATE docs.onb_candidates SET id_doc_type = CASE id_doc_type WHEN 'CNI' THEN 'CIN' WHEN 'PASSPORT' THEN 'PASSPORT' ELSE NULL END WHERE id_doc_type IS NOT NULL;
ALTER TABLE docs.onb_candidates ADD CONSTRAINT onb_candidates_id_doc_type_check CHECK (id_doc_type IN ('CIP','CIN','PASSPORT'));

-- L'approbation ne tente plus d'activation silencieuse : la création du compte est explicite (Edge Function).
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
  RETURN jsonb_build_object('stage', v_to, 'activation', v_act);
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_onb_prepare(p_admin_id uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE v_admin uuid; c docs.onb_candidates%ROWTYPE;
BEGIN
  v_admin := admin.docs_assert_admin(p_admin_id);
  SELECT * INTO c FROM docs.onb_candidates WHERE id_candidate = p_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidat introuvable' USING ERRCODE = 'P0002'; END IF;
  IF c.stage NOT IN ('APPROVED','ACTIVE') THEN RAISE EXCEPTION 'Le dossier doit d''abord être approuvé' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('adminUserId', v_admin, 'candidate', to_jsonb(c));
END $fn$;

-- Création idempotente du profil artisan + dossier KYC validé (appelée par l'Edge Function, service_role)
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

  SELECT id_category INTO v_cat FROM public.categories
   WHERE is_active = true AND name = ANY (c.trades) ORDER BY array_position(c.trades, name::text) LIMIT 1;
  IF v_cat IS NULL THEN RAISE EXCEPTION 'Aucune catégorie correspondant aux métiers du candidat'; END IF;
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

REVOKE ALL ON FUNCTION admin.docs_onb_prepare(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin.docs_onb_prepare(uuid,uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION admin.onb_provision(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION admin.onb_provision(uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION admin.docs_onb_review(uuid,uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin.docs_onb_review(uuid,uuid,text,text) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
