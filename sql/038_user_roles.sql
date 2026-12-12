-- ═══════════════════════════════════════════════════════════════════════
--  038 — Rôles attribuables depuis le dashboard (fiche utilisateur)
--  • Rôle PROJET : étiquette sans accès au dashboard (ex. Référent artisans).
--  • Rôle d'ACCÈS : un des rôles admin.roles (ADMIN, MODERATOR, FINANCE, OPERATIONS…), avec date d'expiration optionnelle.
--  Chaque attribution / retrait est journalisé (admin.role_events) et notifié par e-mail (edge function send-role-email).
--  Droits : rôles projet = SUPER_ADMIN ou ADMIN ; rôles d'accès = SUPER_ADMIN uniquement, jamais sur soi-même.
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TABLE IF NOT EXISTS admin.project_roles (
  code        varchar(40) PRIMARY KEY,
  label       varchar(80) NOT NULL,
  description text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO admin.project_roles (code, label, description) VALUES
 ('REFERENT_ARTISANS', 'Référent(e) artisans',  'Recrute et accompagne les artisans de son métier et de sa zone, et fait le lien avec l''équipe Handyra.'),
 ('CONSEILLER_METIER', 'Conseiller(ère) métier','Apporte son expertise de terrain : catégories de services, tarifs réalistes, libellés et scénarios de test.'),
 ('SUCCES_ARTISANS',   'Succès artisans',        'Aide les artisans dans leurs premiers pas : profil, vérification d''identité (KYC), premières missions.'),
 ('COMMUNAUTE_BETA',   'Communauté bêta',        'Garde le lien avec les testeurs, collecte leurs retours et prépare les prochaines vagues de tests.'),
 ('AMBASSADEUR',       'Ambassadeur(rice)',      'Représente Handyra auprès de son entourage et de sa communauté.')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS admin.user_project_roles (
  id_upr     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id_user) ON DELETE CASCADE,
  role_code  varchar(40) NOT NULL REFERENCES admin.project_roles(code),
  note       text,
  granted_by uuid REFERENCES public.users(id_user),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.users(id_user)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_project_roles_active ON admin.user_project_roles (user_id, role_code) WHERE revoked_at IS NULL;

-- Journal des attributions / retraits + statut de la notification e-mail
CREATE TABLE IF NOT EXISTS admin.role_events (
  id_event      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES public.users(id_user) ON DELETE CASCADE,
  kind          varchar(10) NOT NULL CHECK (kind IN ('GRANT','REVOKE')),
  scope         varchar(10) NOT NULL CHECK (scope IN ('PROJECT','ACCESS')),
  role_code     varchar(40) NOT NULL,
  role_label    varchar(80) NOT NULL,
  expires_at    timestamptz,
  note          text,
  actor_id      uuid REFERENCES public.users(id_user),
  created_at    timestamptz NOT NULL DEFAULT now(),
  notify_status varchar(10) CHECK (notify_status IN ('SENT','FAILED','SKIPPED')),
  notify_error  text,
  provider_id   text,
  notified_at   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_role_events_user ON admin.role_events (user_id, created_at DESC);
ALTER TABLE admin.project_roles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin.user_project_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin.role_events        ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON admin.project_roles, admin.user_project_roles, admin.role_events FROM PUBLIC, anon, authenticated;

-- ── Garde-fous communs ────────────────────────────────────────────────
-- Renvoie l'id public de l'acteur ; p_need = 'project' (SUPER_ADMIN/ADMIN) ou 'access' (SUPER_ADMIN)
CREATE OR REPLACE FUNCTION admin._roles_actor(p_admin_id uuid, p_need text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid;
BEGIN
  v_actor := admin.docs_assert_admin(p_admin_id);
  IF p_need = 'access' AND NOT admin.has_role(v_actor, 'SUPER_ADMIN') THEN
    RAISE EXCEPTION 'Seul un SUPER_ADMIN peut gérer les accès au dashboard' USING ERRCODE = '42501';
  END IF;
  IF p_need = 'project' AND NOT (admin.has_role(v_actor, 'SUPER_ADMIN') OR admin.has_role(v_actor, 'ADMIN')) THEN
    RAISE EXCEPTION 'Réservé aux administrateurs' USING ERRCODE = '42501';
  END IF;
  RETURN v_actor;
END $fn$;

-- ── Lecture : rôles d'un utilisateur + catalogues ─────────────────────
CREATE OR REPLACE FUNCTION admin.user_roles_get(p_admin_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'project');
  RETURN jsonb_build_object(
    'canManageAccess', admin.has_role(v_actor, 'SUPER_ADMIN') AND v_actor <> p_user_id,
    'hasEmail', (SELECT email IS NOT NULL AND btrim(email) <> '' FROM public.users WHERE id_user = p_user_id),
    'projectRoles', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label, 'description', r.description,
                       'note', x.note, 'grantedAt', x.granted_at, 'grantedBy', g.full_name) ORDER BY x.granted_at)
                    FROM admin.user_project_roles x JOIN admin.project_roles r ON r.code = x.role_code
                    LEFT JOIN public.users g ON g.id_user = x.granted_by
                   WHERE x.user_id = p_user_id AND x.revoked_at IS NULL), '[]'::jsonb),
    'accessRole', (SELECT jsonb_build_object('roleName', ar.role_name, 'description', ar.description,
                          'grantedAt', au.granted_at, 'expiresAt', au.expires_at, 'grantedBy', g.full_name)
                     FROM admin.users au JOIN admin.roles ar ON ar.id_role = au.role_id LEFT JOIN public.users g ON g.id_user = au.granted_by
                    WHERE au.user_id = p_user_id AND au.is_active AND (au.expires_at IS NULL OR au.expires_at > now()) LIMIT 1),
    'catalog', jsonb_build_object(
      'project', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', code, 'label', label, 'description', description) ORDER BY label)
                             FROM admin.project_roles WHERE is_active), '[]'::jsonb),
      'access',  COALESCE((SELECT jsonb_agg(jsonb_build_object('roleName', role_name, 'description', description) ORDER BY role_name)
                             FROM admin.roles WHERE role_name <> 'SUPER_ADMIN'), '[]'::jsonb)),
    'history', COALESCE((SELECT jsonb_agg(jsonb_build_object('kind', e.kind, 'scope', e.scope, 'label', e.role_label, 'at', e.created_at,
                          'by', a.full_name, 'notify', e.notify_status) ORDER BY e.created_at DESC)
                    FROM (SELECT * FROM admin.role_events WHERE user_id = p_user_id ORDER BY created_at DESC LIMIT 10) e
                    LEFT JOIN public.users a ON a.id_user = e.actor_id), '[]'::jsonb));
END $fn$;

-- ── Rôle projet : attribuer / retirer ─────────────────────────────────
CREATE OR REPLACE FUNCTION admin.user_project_role_grant(p_admin_id uuid, p_user_id uuid, p_code text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid; r admin.project_roles%ROWTYPE; v_ev uuid;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'project');
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id_user = p_user_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Utilisateur introuvable' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO r FROM admin.project_roles WHERE code = p_code AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rôle inconnu' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM admin.user_project_roles WHERE user_id = p_user_id AND role_code = p_code AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'Cet utilisateur a déjà ce rôle' USING ERRCODE = '23505';
  END IF;
  INSERT INTO admin.user_project_roles (user_id, role_code, note, granted_by) VALUES (p_user_id, p_code, nullif(btrim(p_note), ''), v_actor);
  INSERT INTO admin.role_events (user_id, kind, scope, role_code, role_label, note, actor_id)
  VALUES (p_user_id, 'GRANT', 'PROJECT', r.code, r.label, nullif(btrim(p_note), ''), v_actor) RETURNING id_event INTO v_ev;
  RETURN jsonb_build_object('eventId', v_ev);
END $fn$;

CREATE OR REPLACE FUNCTION admin.user_project_role_revoke(p_admin_id uuid, p_user_id uuid, p_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid; r admin.project_roles%ROWTYPE; v_ev uuid;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'project');
  SELECT * INTO r FROM admin.project_roles WHERE code = p_code;
  UPDATE admin.user_project_roles SET revoked_at = now(), revoked_by = v_actor
   WHERE user_id = p_user_id AND role_code = p_code AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rôle non attribué' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO admin.role_events (user_id, kind, scope, role_code, role_label, actor_id)
  VALUES (p_user_id, 'REVOKE', 'PROJECT', r.code, r.label, v_actor) RETURNING id_event INTO v_ev;
  RETURN jsonb_build_object('eventId', v_ev);
END $fn$;

-- ── Rôle d'accès dashboard : attribuer / retirer (SUPER_ADMIN, pas sur soi-même) ──
CREATE OR REPLACE FUNCTION admin.user_access_role_grant(p_admin_id uuid, p_user_id uuid, p_role_name text, p_expires_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid; v_role admin.roles%ROWTYPE; u public.users%ROWTYPE; v_ev uuid; v_row uuid;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'access');
  IF v_actor = p_user_id THEN RAISE EXCEPTION 'Vous ne pouvez pas modifier vos propres accès' USING ERRCODE = '42501'; END IF;
  SELECT * INTO u FROM public.users WHERE id_user = p_user_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Utilisateur introuvable' USING ERRCODE = 'P0002'; END IF;
  IF u.status IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION 'Le compte doit être actif' USING ERRCODE = '22023'; END IF;
  IF u.auth_id IS NULL OR u.email IS NULL OR btrim(u.email) = '' THEN
    RAISE EXCEPTION 'Ce compte n''a pas d''e-mail de connexion : impossible de donner un accès au dashboard' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_role FROM admin.roles WHERE role_name = p_role_name AND role_name <> 'SUPER_ADMIN';
  IF NOT FOUND THEN RAISE EXCEPTION 'Rôle d''accès inconnu (SUPER_ADMIN non attribuable ici)' USING ERRCODE = 'P0002'; END IF;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN RAISE EXCEPTION 'La date d''expiration doit être dans le futur' USING ERRCODE = '22023'; END IF;

  SELECT id_admin_user INTO v_row FROM admin.users WHERE user_id = p_user_id ORDER BY granted_at DESC LIMIT 1;
  IF v_row IS NULL THEN
    INSERT INTO admin.users (user_id, role_id, is_active, granted_by, granted_at, expires_at) VALUES (p_user_id, v_role.id_role, true, v_actor, now(), p_expires_at);
  ELSE
    UPDATE admin.users SET role_id = v_role.id_role, is_active = true, granted_by = v_actor, granted_at = now(),
           expires_at = p_expires_at, revoked_at = NULL, revoked_by = NULL WHERE id_admin_user = v_row;
  END IF;
  INSERT INTO admin.role_events (user_id, kind, scope, role_code, role_label, expires_at, actor_id)
  VALUES (p_user_id, 'GRANT', 'ACCESS', v_role.role_name, v_role.role_name, p_expires_at, v_actor) RETURNING id_event INTO v_ev;
  RETURN jsonb_build_object('eventId', v_ev);
END $fn$;

CREATE OR REPLACE FUNCTION admin.user_access_role_revoke(p_admin_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid; v_name text; v_ev uuid;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'access');
  IF v_actor = p_user_id THEN RAISE EXCEPTION 'Vous ne pouvez pas modifier vos propres accès' USING ERRCODE = '42501'; END IF;
  SELECT ar.role_name INTO v_name FROM admin.users au JOIN admin.roles ar ON ar.id_role = au.role_id
   WHERE au.user_id = p_user_id AND au.is_active LIMIT 1;
  IF v_name IS NULL THEN RAISE EXCEPTION 'Aucun accès actif' USING ERRCODE = 'P0002'; END IF;
  IF v_name = 'SUPER_ADMIN' THEN RAISE EXCEPTION 'Un SUPER_ADMIN ne se retire pas depuis cet écran' USING ERRCODE = '42501'; END IF;
  UPDATE admin.users SET is_active = false, revoked_at = now(), revoked_by = v_actor WHERE user_id = p_user_id AND is_active;
  INSERT INTO admin.role_events (user_id, kind, scope, role_code, role_label, actor_id)
  VALUES (p_user_id, 'REVOKE', 'ACCESS', v_name, v_name, v_actor) RETURNING id_event INTO v_ev;
  RETURN jsonb_build_object('eventId', v_ev);
END $fn$;

-- ── Notification e-mail : préparation et résultat (appelées par l'edge function avec le JWT de l'admin) ──
CREATE OR REPLACE FUNCTION admin.role_notify_prepare(p_admin_id uuid, p_event_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
DECLARE v_actor uuid; e admin.role_events%ROWTYPE; u public.users%ROWTYPE; v_desc text; v_by text;
BEGIN
  v_actor := admin._roles_actor(p_admin_id, 'project');
  SELECT * INTO e FROM admin.role_events WHERE id_event = p_event_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Événement introuvable' USING ERRCODE = 'P0002'; END IF;
  IF e.notify_status = 'SENT' THEN RETURN jsonb_build_object('skipped', 'already_sent'); END IF;
  SELECT * INTO u FROM public.users WHERE id_user = e.user_id;
  IF u.email IS NULL OR btrim(u.email) = '' THEN
    UPDATE admin.role_events SET notify_status = 'SKIPPED', notify_error = 'Pas d''e-mail' WHERE id_event = p_event_id;
    RETURN jsonb_build_object('skipped', 'no_email');
  END IF;
  v_desc := CASE e.scope WHEN 'PROJECT' THEN (SELECT description FROM admin.project_roles WHERE code = e.role_code)
                         ELSE (SELECT description FROM admin.roles WHERE role_name = e.role_code) END;
  SELECT full_name INTO v_by FROM public.users WHERE id_user = e.actor_id;
  RETURN jsonb_build_object('eventId', e.id_event, 'kind', e.kind, 'scope', e.scope, 'to', u.email, 'name', u.full_name,
    'role', e.role_label, 'roleCode', e.role_code, 'description', v_desc, 'note', e.note, 'expiresAt', e.expires_at, 'by', v_by);
END $fn$;

CREATE OR REPLACE FUNCTION admin.role_notify_result(p_admin_id uuid, p_event_id uuid, p_status text, p_provider text DEFAULT NULL, p_error text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','pg_temp' AS $fn$
BEGIN
  PERFORM admin._roles_actor(p_admin_id, 'project');
  IF p_status NOT IN ('SENT','FAILED') THEN RAISE EXCEPTION 'Statut invalide' USING ERRCODE = '22023'; END IF;
  UPDATE admin.role_events SET notify_status = p_status, provider_id = p_provider, notify_error = left(p_error, 500), notified_at = now() WHERE id_event = p_event_id;
END $fn$;

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'admin' AND p.proname IN ('_roles_actor','user_roles_get','user_project_role_grant','user_project_role_revoke',
                  'user_access_role_grant','user_access_role_revoke','role_notify_prepare','role_notify_result') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.sig);
  END LOOP;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
