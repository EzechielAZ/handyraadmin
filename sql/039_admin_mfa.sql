-- ═══════════════════════════════════════════════════════════════════════
--  039 — 2FA (TOTP) obligatoire pour l'accès au dashboard
--  Règle appliquée EN BASE (pas seulement dans l'interface), à l'entrée de tous les gardes admin :
--   • compte ayant un facteur TOTP vérifié  → session AAL2 exigée immédiatement ;
--   • compte sans facteur                   → toléré jusqu'à admin.security_settings.mfa_enforce_after, puis refusé
--     (il peut toujours atteindre l'écran d'activation, qui n'utilise pas ces gardes).
--  Les appels internes (cron, SQL Editor, service_role : pas de JWT utilisateur) ne sont pas concernés.
--  Secours : admin.mfa_reset(admin, user) (SUPER_ADMIN, en AAL2) ou, en dernier recours dans le SQL Editor :
--     delete from auth.mfa_factors where user_id = (select auth_id from public.users where email = '...');
-- ═══════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS admin.security_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mfa_enforce_after timestamptz
);
INSERT INTO admin.security_settings (id, mfa_enforce_after) VALUES (1, '2026-12-15 16:00:00+00') ON CONFLICT (id) DO NOTHING;
ALTER TABLE admin.security_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin.security_settings FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION admin._mfa_gate() RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','admin','auth','pg_temp' AS $fn$
DECLARE v_uid uuid; v_role text; v_aal text; v_after timestamptz;
BEGIN
  BEGIN
    v_uid := auth.uid(); v_role := coalesce(auth.jwt() ->> 'role', ''); v_aal := coalesce(auth.jwt() ->> 'aal', 'aal1');
  EXCEPTION WHEN OTHERS THEN RETURN;
  END;
  IF v_uid IS NULL OR v_role = 'service_role' OR v_aal = 'aal2' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM auth.mfa_factors WHERE user_id = v_uid AND status = 'verified') THEN
    RAISE EXCEPTION 'MFA_REQUIRED : vérification en deux étapes requise' USING ERRCODE = '42501';
  END IF;
  SELECT mfa_enforce_after INTO v_after FROM admin.security_settings WHERE id = 1;
  IF v_after IS NOT NULL AND now() > v_after THEN
    RAISE EXCEPTION 'MFA_ENROLL_REQUIRED : activez la vérification en deux étapes' USING ERRCODE = '42501';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION admin._mfa_gate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin._mfa_gate() TO authenticated, service_role;

-- Branche le verrou dans chaque garde (première instruction après le BEGIN principal)
DO $$ DECLARE f record; d text; BEGIN
  FOR f IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'admin' AND p.proname IN ('docs_assert_admin','_finance_assert','_missions_assert','_reports_assert','_users_assert') LOOP
    d := pg_get_functiondef(f.oid);
    IF d NOT LIKE '%_mfa_gate%' THEN
      d := regexp_replace(d, '\mBEGIN\M', E'BEGIN\n  PERFORM admin._mfa_gate();');
      EXECUTE d;
    END IF;
  END LOOP;
END $$;

-- Politique lisible par l'écran de connexion (aucune donnée sensible)
CREATE OR REPLACE FUNCTION public.mfa_policy() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'admin','public','pg_temp' AS $$
  SELECT jsonb_build_object('enforceAfter', mfa_enforce_after, 'enforced', coalesce(now() > mfa_enforce_after, false)) FROM admin.security_settings WHERE id = 1 $$;
REVOKE ALL ON FUNCTION public.mfa_policy() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mfa_policy() TO authenticated;

-- Secours : un SUPER_ADMIN (lui-même en AAL2) réinitialise la 2FA d'un collègue qui a perdu son téléphone
CREATE OR REPLACE FUNCTION admin.mfa_reset(p_admin_id uuid, p_user_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','auth','pg_temp' AS $fn$
DECLARE v_actor uuid; v_auth uuid; n int;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'access');
  IF v_actor = p_user_id THEN RAISE EXCEPTION 'Demandez à un autre SUPER_ADMIN de réinitialiser votre 2FA' USING ERRCODE = '42501'; END IF;
  SELECT auth_id INTO v_auth FROM public.users WHERE id_user = p_user_id;
  IF v_auth IS NULL THEN RAISE EXCEPTION 'Utilisateur introuvable' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM auth.mfa_factors WHERE user_id = v_auth; GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('removed', n);
END $fn$;

-- Prolonger / avancer la date d'obligation (SUPER_ADMIN)
CREATE OR REPLACE FUNCTION admin.security_set_mfa_deadline(p_admin_id uuid, p_after timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
BEGIN
  PERFORM admin._roles_actor(p_admin_id, 'access');
  UPDATE admin.security_settings SET mfa_enforce_after = p_after WHERE id = 1;
END $fn$;
REVOKE ALL ON FUNCTION admin.mfa_reset(uuid, uuid), admin.security_set_mfa_deadline(uuid, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin.mfa_reset(uuid, uuid), admin.security_set_mfa_deadline(uuid, timestamptz) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
