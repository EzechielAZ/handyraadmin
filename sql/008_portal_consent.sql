-- ═══════════════════════════════════════════════════════════════════════
--  008 — Portail testeur : consentement de première visite
--  Pré-requis : 003, 007.  Rollback : ALTER TABLE docs.test_testers DROP COLUMN consented_at;
--             DROP FUNCTION public.portal_consent(text);  (puis ré-appliquer 007 pour portal_open)
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE docs.test_testers ADD COLUMN IF NOT EXISTS consented_at timestamptz;

-- portal_open renvoie en plus consentAt (null tant que le testeur n'a pas accepté) et logoUrl (company_settings)
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1))
$$;

CREATE OR REPLACE FUNCTION public.portal_consent(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $fn$
DECLARE t docs.test_testers%ROWTYPE;
BEGIN
  t := admin._portal_tester(p_token);
  UPDATE docs.test_testers SET consented_at = COALESCE(consented_at, now()) WHERE id_tester = t.id_tester;
  RETURN jsonb_build_object('ok', true);
END $fn$;

REVOKE ALL ON FUNCTION public.portal_consent(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.portal_open(text,jsonb), public.portal_consent(text) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
