-- ═══════════════════════════════════════════════════════════════════════
--  011 — Suppression logique (soft delete) des campagnes de test
--  Pré-requis : 001.  Rollback : ALTER TABLE docs.test_campaigns DROP COLUMN deleted_at, DROP COLUMN deleted_by;
--             DROP FUNCTION admin.docs_test_campaign_delete(uuid,uuid);  (puis ré-appliquer la liste de 001)
-- ═══════════════════════════════════════════════════════════════════════
BEGIN;

ALTER TABLE docs.test_campaigns ADD COLUMN IF NOT EXISTS deleted_at timestamptz, ADD COLUMN IF NOT EXISTS deleted_by uuid;

CREATE OR REPLACE FUNCTION admin.docs_test_campaign_delete(p_admin_id uuid, p_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp'
AS $fn$
DECLARE v_actor uuid; c docs.test_campaigns%ROWTYPE;
BEGIN
  v_actor := admin.docs_tests_assert(p_admin_id, 'write');
  SELECT * INTO c FROM docs.test_campaigns WHERE id_campaign = p_campaign_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne introuvable' USING ERRCODE = 'P0002'; END IF;
  IF c.status = 'ACTIVE' THEN
    RAISE EXCEPTION 'Une campagne en cours ne peut pas être supprimée : mettez-la en pause ou clôturez-la d''abord' USING ERRCODE = '22023';
  END IF;
  UPDATE docs.test_campaigns SET deleted_at = now(), deleted_by = v_actor WHERE id_campaign = p_campaign_id;
  -- Les liens des testeurs cessent immédiatement de fonctionner (et plus aucun e-mail ne part)
  UPDATE docs.test_testers SET status = 'REMOVED' WHERE campaign_id = p_campaign_id AND status <> 'REMOVED';
  PERFORM admin.docs_log_activity(v_actor, 'TEST_CAMPAIGN', p_campaign_id, 'DELETED', NULL, jsonb_build_object('code', c.code));
  RETURN jsonb_build_object('ok', true, 'code', c.code);
END $fn$;
GRANT EXECUTE ON FUNCTION admin.docs_test_campaign_delete(uuid,uuid) TO authenticated, service_role;

-- La liste et les compteurs ignorent les campagnes supprimées (réécriture de la fonction existante)
DO $do$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('admin.docs_test_campaign_list(uuid,text,text,uuid,integer,integer)'::regprocedure);
  d := replace(d, 'WHERE (p_status IS NULL OR c.status = p_status)', 'WHERE c.deleted_at IS NULL AND (p_status IS NULL OR c.status = p_status)');
  d := replace(d, 'FROM docs.test_campaigns GROUP BY status', 'FROM docs.test_campaigns WHERE deleted_at IS NULL GROUP BY status');
  IF position('c.deleted_at IS NULL' in d) = 0 THEN RAISE EXCEPTION 'Réécriture de docs_test_campaign_list impossible (définition inattendue)'; END IF;
  EXECUTE d;
END $do$;

NOTIFY pgrst, 'reload schema';
COMMIT;
