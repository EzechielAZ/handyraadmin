-- ═══════════════════════════════════════════════════════════════════════
--  009 — Versions de l'application (APK / TestFlight) proposées aux testeurs
--  Pré-requis : 001, 007, 008.
--  Rollback : DROP FUNCTION admin.docs_apprelease_list(uuid), admin.docs_apprelease_save(uuid,jsonb), admin.docs_apprelease_delete(uuid,uuid);
--             DROP TABLE docs.app_releases; (puis ré-appliquer 008 pour portal_open)
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS docs.app_releases (
  id_release    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform      varchar(8)  NOT NULL CHECK (platform IN ('ANDROID','IOS')),
  version       varchar(40) NOT NULL,
  build         varchar(40),
  download_url  text        NOT NULL CHECK (download_url ~ '^https://'),
  file_size     bigint CHECK (file_size IS NULL OR file_size >= 0),
  release_notes text,
  is_published  boolean NOT NULL DEFAULT true,
  created_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_releases ON docs.app_releases (platform, version, coalesce(build, ''));
ALTER TABLE docs.app_releases ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION admin._release_json(r docs.app_releases)
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', r.id_release, 'platform', r.platform, 'version', r.version, 'build', r.build,
    'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes,
    'isPublished', r.is_published, 'createdAt', r.created_at)
$$;

CREATE OR REPLACE FUNCTION admin.docs_apprelease_list(p_admin_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp'
AS $fn$
BEGIN
  PERFORM admin.docs_tests_assert(p_admin_id, 'read');
  RETURN COALESCE((SELECT jsonb_agg(admin._release_json(r) ORDER BY r.created_at DESC) FROM docs.app_releases r), '[]'::jsonb);
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_apprelease_save(p_admin_id uuid, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp'
AS $fn$
DECLARE v_actor uuid; r docs.app_releases; v_id uuid := nullif(p_payload->>'id','')::uuid;
BEGIN
  v_actor := admin.docs_tests_assert(p_admin_id, 'write');
  IF v_id IS NULL THEN
    INSERT INTO docs.app_releases (platform, version, build, download_url, file_size, release_notes, is_published, created_by)
    VALUES (p_payload->>'platform', btrim(p_payload->>'version'), nullif(btrim(coalesce(p_payload->>'build','')),''),
            btrim(p_payload->>'downloadUrl'), nullif(p_payload->>'fileSize','')::bigint,
            nullif(btrim(coalesce(p_payload->>'notes','')),''), coalesce((p_payload->>'isPublished')::boolean, true), v_actor)
    RETURNING * INTO r;
  ELSE
    UPDATE docs.app_releases SET
      platform = coalesce(p_payload->>'platform', platform), version = coalesce(btrim(p_payload->>'version'), version),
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
  RAISE EXCEPTION 'Cette version existe déjà pour cette plateforme' USING ERRCODE = '23505';
END $fn$;

CREATE OR REPLACE FUNCTION admin.docs_apprelease_delete(p_admin_id uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp'
AS $fn$
BEGIN
  PERFORM admin.docs_tests_assert(p_admin_id, 'write');
  DELETE FROM docs.app_releases WHERE id_release = p_id;
  RETURN jsonb_build_object('ok', true);
END $fn$;

GRANT EXECUTE ON FUNCTION admin.docs_apprelease_list(uuid), admin.docs_apprelease_save(uuid,jsonb), admin.docs_apprelease_delete(uuid,uuid) TO authenticated, service_role;

-- Le portail reçoit les versions publiées qui correspondent à la version de SA campagne (app_build)
CREATE OR REPLACE FUNCTION public.portal_open(p_token text, p_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'admin','docs','public','pg_temp'
AS $$
  SELECT admin.portal_open(p_token, p_device)
      || jsonb_build_object(
           'consentAt', (SELECT t.consented_at FROM docs.test_testers t WHERE t.invite_token = p_token),
           'logoUrl',   (SELECT cs.company_logo_url FROM public.company_settings cs ORDER BY cs.updated_at DESC NULLS LAST LIMIT 1),
           'releases',  COALESCE((SELECT jsonb_agg(jsonb_build_object('platform', r.platform, 'version', r.version, 'build', r.build,
                                   'downloadUrl', r.download_url, 'fileSize', r.file_size, 'notes', r.release_notes) ORDER BY r.created_at DESC)
                           FROM docs.test_testers t
                           JOIN docs.test_campaigns c ON c.id_campaign = t.campaign_id
                           JOIN docs.app_releases r ON r.is_published AND r.version = c.app_build
                          WHERE t.invite_token = p_token), '[]'::jsonb))
$$;
GRANT EXECUTE ON FUNCTION public.portal_open(text,jsonb) TO anon, authenticated, service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
