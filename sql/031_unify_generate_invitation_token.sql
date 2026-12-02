-- 031 : une seule fonction generate_invitation_token (signature avec artisan_service_id) avec tous les contrôles
BEGIN;

-- Validité d'un QR : 7 jours (168 h), modifiable via invitation.token_expiry_hours
DO $$
DECLARE t text; c text;
BEGIN
  SELECT data_type INTO t FROM information_schema.columns WHERE table_schema='public' AND table_name='app_settings' AND column_name='setting_value';
  c := CASE WHEN t IN ('jsonb','json') THEN t ELSE 'text' END;
  EXECUTE format('UPDATE public.app_settings SET setting_value = $1::%s WHERE setting_key = $2', c) USING '168', 'invitation.token_expiry_hours';
END $$;

CREATE OR REPLACE FUNCTION public.generate_invitation_token(
  p_token_type text, p_amount numeric, p_description text DEFAULT NULL, p_client_name text DEFAULT NULL, p_artisan_service_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_artisan_id uuid; v_kyc varchar; v_max numeric; v_hours int; v_expires timestamptz; v_token_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'P0001'; END IF;
  SELECT id_user INTO v_artisan_id FROM public.users WHERE auth_id = auth.uid();
  IF v_artisan_id IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'Artisan introuvable'); END IF;

  IF p_token_type NOT IN ('DEVIS', 'REFERRAL') THEN RAISE EXCEPTION 'INVALID_TOKEN_TYPE' USING ERRCODE = 'P0001'; END IF;

  SELECT kyc_status INTO v_kyc FROM public.artisan_profiles WHERE id_artisan = v_artisan_id;
  IF v_kyc IS DISTINCT FROM 'VALIDATED' THEN RAISE EXCEPTION 'KYC_NOT_VALIDATED' USING ERRCODE = 'P0001'; END IF;

  IF p_token_type = 'DEVIS' THEN
    IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001'; END IF;
    SELECT COALESCE(setting_value::numeric, 500000) INTO v_max FROM public.app_settings WHERE setting_key = 'invitation.devis_max_amount';
    v_max := COALESCE(v_max, 500000);
    IF p_amount > v_max THEN RAISE EXCEPTION 'AMOUNT_EXCEEDS_LIMIT (max=%)', v_max USING ERRCODE = 'P0001'; END IF;
  END IF;

  SELECT COALESCE(setting_value::int, 168) INTO v_hours FROM public.app_settings WHERE setting_key = 'invitation.token_expiry_hours';
  v_expires := now() + (COALESCE(v_hours, 168) || ' hours')::interval;

  INSERT INTO public.invitation_tokens (token_type, amount, description, client_name, artisan_id, status, expires_at, artisan_service_id)
  VALUES (p_token_type, p_amount, p_description, p_client_name, v_artisan_id, 'PENDING', v_expires, p_artisan_service_id)
  RETURNING id_token INTO v_token_id;

  RETURN jsonb_build_object('success', true, 'token', v_token_id, 'token_type', p_token_type, 'expires_at', v_expires);
END $$;

-- L'ancienne signature (non utilisée depuis le 25 octobre) disparaît : plus d'ambiguïté ni de doublon
DROP FUNCTION IF EXISTS public.generate_invitation_token(character varying, numeric, text, character varying);

NOTIFY pgrst, 'reload schema';
COMMIT;
