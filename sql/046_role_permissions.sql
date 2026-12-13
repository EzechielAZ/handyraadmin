-- 046 role_permissions (migrations « role_permissions_tables » et « role_permissions_functions »)
-- Permissions pilotées par la base : admin.permissions (catalogue), admin.role_permissions (rôle × permission),
-- admin.role_permission_events (audit). Gardes serveur basées sur les permissions :
-- _analytics_assert, _reports_assert, _missions_assert, _finance_assert (via _perm_assert / has_any_perm).
-- public.get_my_permissions() alimente l'interface ; admin.roles_permissions_matrix / role_permission_set
-- (SUPER_ADMIN) pilotent la matrice. SUPER_ADMIN : toujours tout (has_any_perm), non modifiable.
-- Autres domaines (artisans, utilisateurs, HPO, docs, tests…) : gardes encore liées au nom du rôle (étape suivante).

-- Lot 1 (migrations « perm_guards_batch1_artisans_users » + « …_session_binding ») :
-- artisans : view_artisans, review_kyc, moderate_artisans ; utilisateurs : view_users, view_user_core/activity/messages/finance,
-- add_user_notes, set_user_status. 12 + 3 fonctions admin.* migrées ; ajout de _perm_assert (2FA + liaison de session) sur les
-- fonctions qui n'avaient qu'un has_role. Débannissement et réactivation d'un artisan banni restent réservés au SUPER_ADMIN.
-- Parité vérifiée rôle par rôle (artisans_list, user_detail_section money/messages/core/activity).

-- Lot 2 (migration « perm_guards_batch2_dashboard_hpo_missions_payments ») :
-- dashboard_* -> view_dashboard_data ; hpo_* -> view_hpo ; missions_list / mission_detail -> view_missions|manage_missions
-- (OPERATIONS peut désormais lire le détail d'une mission, aligné sur _missions_assert) ; reports_list -> view_reports|manage_reports ;
-- payments_list / payments_stats -> view_payments|manage_payments (MODERATOR n'y a plus accès, aligné sur _finance_assert).
-- Chaque garde vérifie d'abord que l'ensemble de rôles remplacé est bien celui attendu, sinon la migration échoue.
-- NB : les tables public.hpo_* n'existent pas encore en base (le module HPO échoue après la garde, indépendamment des permissions).

-- Lot 3 (migration « perm_guards_batch3_docs_tests ») : admin.docs_assert_admin lit désormais admin.role_permissions
-- (view_docs / manage_docs / manage_<domaine> ; view_tests / manage_tests). admin.docs_permissions est obsolète.
-- Parité vérifiée 48/48 contre l'ancienne table. Seuls restent liés au rôle, volontairement : débannissement, réactivation d'un artisan
-- banni, gestion des accès (SUPER_ADMIN), écritures app_settings / categories (RLS is_super_admin).
-- Test de non-régression : sql/tests/rbac_parity.sql

-- Nettoyage (migration « perm_menus_onboarding_cleanup ») : manage_artisans / manage_users supprimées (doublons).
-- Menus et routes : Artisans/Badges -> view_artisans, Utilisateurs -> view_users, Onboarding -> manage_onboarding.
-- docs_onb_* passaient par docs_assert_admin sans domaine : tout admin actif (dont Marketing) pouvait lister/supprimer l'onboarding.
-- Elles exigent désormais manage_onboarding (admin._onb_assert). Audit : aucune fonction admin.* à p_admin_id sans garde.

-- Rôles d'accès personnalisables (migration « access_roles_custom ») : admin.roles gagne label / is_system / is_active / sort ;
-- le CHECK sur la liste fermée est remplacé par un contrôle de format. admin.access_role_upsert (SUPER_ADMIN) crée / modifie /
-- désactive (jamais de suppression ; refus s'il reste des membres ; SUPER_ADMIN et rôles système protégés) et peut copier les
-- permissions d'un rôle existant (hors permissions verrouillées). user_access_role_grant ignore les rôles désactivés et écrit le
-- libellé dans l'e-mail. Le Journal trace créations / désactivations (scope ROLE).
