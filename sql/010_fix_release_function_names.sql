-- 010 — Correctif : la fonction admin.docs_release_list(uuid) de 009 entrait en conflit (PGRST203)
-- avec admin.docs_release_list(...) du module Documentation. On supprime SEULEMENT la version à 1 argument
-- (celle de 009), puis ré-exécutez 009 (renommé : docs_apprelease_list / _save / _delete).
DROP FUNCTION IF EXISTS admin.docs_release_list(uuid);
NOTIFY pgrst, 'reload schema';
