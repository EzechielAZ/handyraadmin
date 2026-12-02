-- 030 : plafond du montant d'un QR de devis imposé côté base (réglage invitation.devis_max_amount, 500000 par défaut)
-- Contexte : la surcharge generate_invitation_token(text,numeric,text,text,uuid) n'avait ni plafond ni contrôle KYC.
BEGIN;

CREATE OR REPLACE FUNCTION admin.trg_guard_devis_amount()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public','admin','pg_temp' AS $$
DECLARE v_max numeric;
BEGIN
  IF NEW.token_type <> 'DEVIS' THEN RETURN NEW; END IF;
  IF NEW.amount IS NULL OR NEW.amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT' USING ERRCODE = 'P0001', DETAIL = 'INVALID_AMOUNT';
  END IF;
  BEGIN
    SELECT COALESCE(setting_value::numeric, 500000) INTO v_max FROM public.app_settings WHERE setting_key = 'invitation.devis_max_amount';
  EXCEPTION WHEN OTHERS THEN v_max := 500000; END;
  v_max := COALESCE(v_max, 500000);
  IF NEW.amount > v_max THEN
    RAISE EXCEPTION 'AMOUNT_EXCEEDS_LIMIT (max=%)', v_max USING ERRCODE = 'P0001', DETAIL = 'AMOUNT_EXCEEDS_LIMIT';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_guard_devis_amount ON public.invitation_tokens;
CREATE TRIGGER trg_guard_devis_amount BEFORE INSERT OR UPDATE OF amount, token_type ON public.invitation_tokens
FOR EACH ROW EXECUTE FUNCTION admin.trg_guard_devis_amount();

NOTIFY pgrst, 'reload schema';
COMMIT;
