-- 018 — Quand les étapes d'un scénario changent, les tests PAS ENCORE COMMENCÉS des testeurs sont mis à jour.
-- Un test commencé garde sa version (cohérence des résultats déjà saisis).
BEGIN;
CREATE OR REPLACE FUNCTION docs._refresh_unstarted_runs(p_scenario uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE r record; n int := 0; v_rev int;
BEGIN
  SELECT revision INTO v_rev FROM docs.test_scenarios WHERE id_scenario = p_scenario;
  FOR r IN
    SELECT tr.id_run FROM docs.test_runs tr
     WHERE tr.scenario_id = p_scenario AND tr.status = 'ASSIGNED'
       AND NOT EXISTS (SELECT 1 FROM docs.test_run_steps x WHERE x.run_id = tr.id_run AND x.status <> 'PENDING')
  LOOP
    DELETE FROM docs.test_run_steps WHERE run_id = r.id_run;
    INSERT INTO docs.test_run_steps (run_id, step_id, position, action_md, expected_md)
      SELECT r.id_run, st.id_step, st.position, st.action_md, st.expected_md
        FROM docs.test_scenario_steps st WHERE st.scenario_id = p_scenario ORDER BY st.position;
    UPDATE docs.test_runs SET scenario_revision = v_rev, updated_at = now() WHERE id_run = r.id_run;
    n := n + 1;
  END LOOP;
  RETURN n;
END $fn$;

CREATE OR REPLACE FUNCTION docs._trg_scenario_steps_changed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE s uuid;
BEGIN
  FOR s IN SELECT DISTINCT scenario_id FROM new_rows LOOP PERFORM docs._refresh_unstarted_runs(s); END LOOP;
  RETURN NULL;
END $fn$;
DROP TRIGGER IF EXISTS trg_scenario_steps_changed ON docs.test_scenario_steps;
CREATE TRIGGER trg_scenario_steps_changed AFTER INSERT ON docs.test_scenario_steps
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION docs._trg_scenario_steps_changed();

-- Mise à niveau immédiate des tests déjà distribués et non commencés
SELECT count(*) AS scenarios_rafraichis FROM (SELECT docs._refresh_unstarted_runs(id_scenario) FROM docs.test_scenarios) x;
NOTIFY pgrst, 'reload schema';
COMMIT;
