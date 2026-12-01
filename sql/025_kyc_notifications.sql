-- 025 : notifie l'artisan quand son KYC est validé ou rejeté (push APP_PUSH via notif_create)
CREATE OR REPLACE FUNCTION public.fn_notify_kyc_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = 'public','admin','pg_temp' AS $$
DECLARE
  v_code text; v_reason text; v_label text; v_title text; v_msg text; v_link text;
BEGIN
  IF NEW.kyc_status IS NOT DISTINCT FROM OLD.kyc_status THEN RETURN NEW; END IF;
  IF NEW.kyc_status NOT IN ('VALIDATED','REJECTED') THEN RETURN NEW; END IF;

  IF NEW.kyc_status = 'VALIDATED' THEN
    v_title := 'Identité validée ✅';
    v_msg   := 'Félicitations ! Votre profil est vérifié. Vous êtes désormais visible auprès des clients et pouvez recevoir des missions.';
    v_link  := 'handyra://home';
  ELSE
    SELECT rejection_code, rejection_reason INTO v_code, v_reason
    FROM public.kyc_submissions
    WHERE artisan_id = NEW.id_artisan AND status IN ('REJECTED','PERMANENTLY_REJECTED')
    ORDER BY reviewed_at DESC NULLS LAST, attempt_number DESC LIMIT 1;

    v_label := CASE v_code
      WHEN 'DOCUMENT_BLURRY'   THEN 'Pièce illisible ou floue'
      WHEN 'DOCUMENT_EXPIRED'  THEN 'Pièce d''identité expirée'
      WHEN 'DOCUMENT_MISMATCH' THEN 'Pièce non conforme aux informations saisies'
      WHEN 'IFU_MISMATCH'      THEN 'Numéro IFU non conforme'
      WHEN 'SELFIE_INVALID'    THEN 'Selfie avec pièce invalide'
      WHEN 'INCOMPLETE_DOSSIER' THEN 'Dossier incomplet'
      ELSE NULL END;

    v_title := 'Vérification d''identité refusée';
    v_msg   := 'Votre dossier n''a pas pu être validé'
      || COALESCE(' : ' || COALESCE(NULLIF(v_reason,''), v_label), '')
      || '. Corrigez-le et soumettez-le à nouveau depuis l''application.';
    v_link  := 'handyra://kyc';
  END IF;

  -- anti-doublon (même décision notifiée dans la dernière minute)
  IF EXISTS (SELECT 1 FROM public.notifications
             WHERE user_id = NEW.id_artisan AND title = v_title
               AND created_at > now() - interval '1 minute') THEN
    RETURN NEW;
  END IF;

  BEGIN
    PERFORM public.notif_create(NEW.id_artisan, 'SYSTEM', v_title, v_msg, v_link,
      jsonb_build_object('kyc_status', NEW.kyc_status, 'rejection_code', v_code),
      'SYSTEM'::notification_subtype);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'KYC notif failed: %', SQLERRM;  -- ne jamais bloquer la décision KYC
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_notify_kyc_decision ON public.artisan_profiles;
CREATE TRIGGER trg_notify_kyc_decision
AFTER UPDATE OF kyc_status ON public.artisan_profiles
FOR EACH ROW EXECUTE FUNCTION public.fn_notify_kyc_decision();
