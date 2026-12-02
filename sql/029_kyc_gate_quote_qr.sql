-- 029 : SEC-2026-0001 — le QR de devis (invitation DEVIS) et l'émission d'un devis exigent un KYC validé, côté base
BEGIN;

CREATE OR REPLACE FUNCTION admin.kyc_assert_validated(p_artisan_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public','admin','pg_temp' AS $$
DECLARE v_status text;
BEGIN
  SELECT kyc_status INTO v_status FROM public.artisan_profiles WHERE id_artisan = p_artisan_id;
  IF v_status IS DISTINCT FROM 'VALIDATED' THEN
    RAISE EXCEPTION 'KYC_NOT_VALIDATED : votre identité doit être vérifiée avant d''émettre un devis'
      USING ERRCODE = 'P0001', DETAIL = 'KYC_NOT_VALIDATED';
  END IF;
END $$;
REVOKE ALL ON FUNCTION admin.kyc_assert_validated(uuid) FROM PUBLIC, anon, authenticated;

-- QR de devis : toute création d'invitation DEVIS passe par ce contrôle (quelle que soit la fonction ou l'insertion directe)
CREATE OR REPLACE FUNCTION admin.trg_guard_devis_invitation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public','admin','pg_temp' AS $$
BEGIN
  IF NEW.token_type = 'DEVIS' THEN PERFORM admin.kyc_assert_validated(NEW.artisan_id); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_devis_invitation ON public.invitation_tokens;
CREATE TRIGGER trg_guard_devis_invitation BEFORE INSERT ON public.invitation_tokens
FOR EACH ROW EXECUTE FUNCTION admin.trg_guard_devis_invitation();

-- Devis : impossible de passer à « envoyé » (ou au-delà) sans KYC validé ; les brouillons restent libres
CREATE OR REPLACE FUNCTION admin.trg_guard_quote_issue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = 'public','admin','pg_temp' AS $$
BEGIN
  IF NEW.status IN ('SENT','VIEWED','ACCEPTED') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    PERFORM admin.kyc_assert_validated(NEW.artisan_id);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_guard_quote_issue ON public.quotes;
CREATE TRIGGER trg_guard_quote_issue BEFORE INSERT OR UPDATE OF status ON public.quotes
FOR EACH ROW EXECUTE FUNCTION admin.trg_guard_quote_issue();

NOTIFY pgrst, 'reload schema';
COMMIT;
