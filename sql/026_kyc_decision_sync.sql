-- 026 : quand le statut KYC du profil est décidé (VALIDATED/REJECTED), le dossier en cours suit
CREATE OR REPLACE FUNCTION admin.trg_sync_submission_on_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public','admin','pg_temp' AS $$
BEGIN
  IF NEW.kyc_status IS NOT DISTINCT FROM OLD.kyc_status THEN RETURN NEW; END IF;
  IF NEW.kyc_status NOT IN ('VALIDATED','REJECTED') THEN RETURN NEW; END IF;

  UPDATE public.kyc_submissions s
     SET status = CASE WHEN NEW.kyc_status = 'VALIDATED' THEN 'APPROVED' ELSE 'REJECTED' END,
         reviewed_at = COALESCE(s.reviewed_at, now()),
         rejection_code = CASE WHEN NEW.kyc_status = 'REJECTED' THEN COALESCE(s.rejection_code, 'OTHER') ELSE s.rejection_code END
   WHERE s.id_submission = (
     SELECT id_submission FROM public.kyc_submissions
      WHERE artisan_id = NEW.id_artisan AND status IN ('SUBMITTED','UNDER_REVIEW')
      ORDER BY attempt_number DESC, created_at DESC LIMIT 1);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_sync_submission_on_decision ON public.artisan_profiles;
CREATE TRIGGER trg_sync_submission_on_decision
AFTER UPDATE OF kyc_status ON public.artisan_profiles
FOR EACH ROW EXECUTE FUNCTION admin.trg_sync_submission_on_decision();

-- Rattrapage : dossiers déjà décidés côté profil mais restés « soumis »
UPDATE public.kyc_submissions s
   SET status = CASE WHEN ap.kyc_status = 'VALIDATED' THEN 'APPROVED' ELSE 'REJECTED' END,
       reviewed_at = COALESCE(s.reviewed_at, now()),
       rejection_code = CASE WHEN ap.kyc_status = 'REJECTED' THEN COALESCE(s.rejection_code, 'OTHER') ELSE s.rejection_code END
  FROM public.artisan_profiles ap
 WHERE ap.id_artisan = s.artisan_id
   AND ap.kyc_status IN ('VALIDATED','REJECTED')
   AND s.status IN ('SUBMITTED','UNDER_REVIEW');
