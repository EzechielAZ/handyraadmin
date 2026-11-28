-- ═══════════════════════════════════════════════════════════════════════
--  012 — Plusieurs APK par version (architecture du téléphone : 64 bits, 32 bits ou universel)
--  Pré-requis : 009, 011.  Rollback : ALTER TABLE docs.app_releases DROP COLUMN abi; (recréer l'index uq_app_releases de 009)
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE docs.app_releases ADD COLUMN IF NOT EXISTS abi varchar(10) NOT NULL DEFAULT 'UNIVERSAL'
  CHECK (abi IN ('UNIVERSAL','ARM64','ARMV7'));
DROP INDEX IF EXISTS docs.uq_app_releases;
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_releases ON docs.app_releases (platform, version, coalesce(build, ''), abi);

CREATE OR REPLACE FUNCTION admin._release_json(r docs.app_releases)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', r.id_release, 'platform', r.platform, 'abi', r.abi, 'version', r.version, 'build', r.build,
    'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes,
    'isPublished', r.is_published, 'createdAt', r.created_at)
$$;

CREATE OR REPLACE FUNCTION admin.docs_apprelease_save(p_admin_id uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp'
AS $fn$
DECLARE v_actor uuid; r docs.app_releases; v_id uuid := nullif(p_payload->>'id','')::uuid;
        v_abi text := coalesce(nullif(p_payload->>'abi',''), 'UNIVERSAL');
BEGIN
  v_actor := admin.docs_tests_assert(p_admin_id, 'write');
  IF v_id IS NULL THEN
    INSERT INTO docs.app_releases (platform, abi, version, build, download_url, file_size, release_notes, is_published, created_by)
    VALUES (p_payload->>'platform', CASE WHEN p_payload->>'platform' = 'IOS' THEN 'UNIVERSAL' ELSE v_abi END,
            btrim(p_payload->>'version'), nullif(btrim(coalesce(p_payload->>'build','')),''),
            btrim(p_payload->>'downloadUrl'), nullif(p_payload->>'fileSize','')::bigint,
            nullif(btrim(coalesce(p_payload->>'notes','')),''), coalesce((p_payload->>'isPublished')::boolean, true), v_actor)
    RETURNING * INTO r;
  ELSE
    UPDATE docs.app_releases SET
      platform = coalesce(p_payload->>'platform', platform),
      abi = CASE WHEN coalesce(p_payload->>'platform', platform) = 'IOS' THEN 'UNIVERSAL' ELSE coalesce(nullif(p_payload->>'abi',''), abi) END,
      version = coalesce(btrim(p_payload->>'version'), version),
      build = CASE WHEN p_payload ? 'build' THEN nullif(btrim(coalesce(p_payload->>'build','')),'') ELSE build END,
      download_url = coalesce(btrim(p_payload->>'downloadUrl'), download_url),
      file_size = CASE WHEN p_payload ? 'fileSize' THEN nullif(p_payload->>'fileSize','')::bigint ELSE file_size END,
      release_notes = CASE WHEN p_payload ? 'notes' THEN nullif(btrim(coalesce(p_payload->>'notes','')),'') ELSE release_notes END,
      is_published = coalesce((p_payload->>'isPublished')::boolean, is_published), updated_at = now()
    WHERE id_release = v_id RETURNING * INTO r;
    IF NOT FOUND THEN RAISE EXCEPTION 'Version introuvable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  RETURN admin._release_json(r);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Cette version existe déjà pour cette plateforme et cette architecture' USING ERRCODE = '23505';
END $fn$;

-- Portail : même contenu qu'en 009, avec l'architecture en plus
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1),
           'releases',  COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', r.platform, 'abi', r.abi, 'version', r.version, 'build', r.build,
                                   'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes) ORDER BY r.created_at DESC)
                           FROM docs.test_testers t
                           JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id
                           JOIN docs.app_releases r ON r.is_published AND r.version = c.app_build
                          WHERE t.invite_token = p_token), '[]'::jsonb))
$$;
GRANT EXECUTE ON FUNCTION public.portal_open(text,jsonb) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
