-- 019 — Action automatique à la validation d'UNE étape : balise [[onpass:ACTION]] dans le texte de l'étape.
BEGIN;
CREATE OR REPLACE FUNCTION docs._trg_step_onpass() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE v_action text; v_tester uuid;
BEGIN
  v_action := substring(NEW.action_md from '\[\[onpass:([A-Z_]+)\]\]');
  IF v_action IS NULL THEN RETURN NEW; END IF;
  SELECT tester_id INTO v_tester FROM docs.test_runs WHERE id_run = NEW.run_id;
  BEGIN
    PERFORM docs._sim_exec(v_tester, v_action, NEW.run_id, 'AUTO');
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'onpass: %', SQLERRM;
  END;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_step_onpass ON docs.test_run_steps;
CREATE TRIGGER trg_step_onpass AFTER UPDATE OF status ON docs.test_run_steps
  FOR EACH ROW WHEN (NEW.status = 'PASSED' AND OLD.status IS DISTINCT FROM 'PASSED' AND NEW.action_md LIKE '%[[onpass:%')
  EXECUTE FUNCTION docs._trg_step_onpass();
NOTIFY pgrst, 'reload schema';
COMMIT;
