-- 016 — Actions simulées : le testeur déclenche (ou le système déclenche à la validation d'un scénario)
-- les actions de la contrepartie (artisan) en appelant les VRAIES fonctions de l'app, avec l'identité de l'artisan.
-- Balises dans le texte des étapes : [[sim:ACTION]] (bouton) et [[after:ACTION]] (automatique à la validation).
BEGIN;
CREATE TABLE IF NOT EXISTS docs.test_sim_log (
  id_log      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tester_id   uuid, run_id uuid, mission_id uuid, artisan_id uuid,
  action      varchar(30) NOT NULL,
  origin      varchar(8)  NOT NULL DEFAULT 'BUTTON',   -- BUTTON | AUTO
  ok          boolean NOT NULL, detail text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON docs.test_sim_log FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION docs._sim_exec(p_tester uuid, p_action text, p_run uuid DEFAULT NULL, p_origin text DEFAULT 'BUTTON')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE
  t docs.test_testers%ROWTYPE; v_client uuid; m public.missions%ROWTYPE; v_artisan uuid; v_auth uuid;
  v_lat numeric; v_lng numeric; res jsonb; v_msg text; qid uuid; v_num text; v_cnt int;
  prev_sub text; prev_claims text; v_err text;
BEGIN
  IF p_action NOT IN ('ARTISAN_ACCEPT','ARTISAN_ON_WAY','ARTISAN_SCAN','ARTISAN_QUOTE') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Action inconnue');
  END IF;
  SELECT * INTO t FROM docs.test_testers WHERE id_tester = p_tester;
  v_client := coalesce(t.user_id, (SELECT id_user FROM public.users WHERE lower(email) = lower(t.email) LIMIT 1));
  IF v_client IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Votre compte Handyra est introuvable. Créez-le avec l''e-mail de votre invitation.');
  END IF;

  -- Mission du testeur (en tant que CLIENT) à l'état attendu par l'action
  SELECT mm.* INTO m FROM public.missions mm
   WHERE mm.client_id = v_client
     AND CASE p_action
           WHEN 'ARTISAN_ACCEPT' THEN mm.status = 'PENDING' AND EXISTS (SELECT 1 FROM public.missions_assignments a WHERE a.mission_id = mm.id_mission AND a.is_current AND a.response_status = 'PENDING')
           WHEN 'ARTISAN_ON_WAY' THEN mm.status = 'ACCEPTED'
           WHEN 'ARTISAN_SCAN'   THEN mm.status IN ('ACCEPTED','ON_WAY')
           ELSE mm.status IN ('ACCEPTED','ON_WAY','IN_PROGRESS') END
   ORDER BY mm.created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    res := jsonb_build_object('ok', false, 'error', 'Aucune mission n''est prête pour cette étape. Faites d''abord l''étape précédente dans l''application.');
    INSERT INTO docs.test_sim_log (tester_id, run_id, action, origin, ok, detail) VALUES (p_tester, p_run, p_action, p_origin, false, res->>'error');
    RETURN res;
  END IF;

  IF p_action = 'ARTISAN_ACCEPT' THEN
    SELECT a.artisan_id INTO v_artisan FROM public.missions_assignments a WHERE a.mission_id = m.id_mission AND a.is_current AND a.response_status = 'PENDING' LIMIT 1;
  ELSE v_artisan := m.artisan_id; END IF;
  SELECT auth_id INTO v_auth FROM public.users WHERE id_user = v_artisan;
  IF v_auth IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'Compte artisan non connectable'); END IF;
  SELECT latitude, longitude INTO v_lat, v_lng FROM public.user_locations WHERE id_location = m.location_id;

  -- Identité de l'artisan pour la durée de l'appel (auth.uid()), puis restauration
  prev_sub := current_setting('request.jwt.claim.sub', true); prev_claims := current_setting('request.jwt.claims', true);
  PERFORM set_config('request.jwt.claim.sub', v_auth::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_auth, 'role', 'authenticated')::text, true);
  BEGIN
    IF p_action = 'ARTISAN_ACCEPT' THEN
      res := public.accept_mission(m.id_mission, v_lat, v_lng, 10);
      IF NOT coalesce((res->>'accepted')::boolean, false) THEN RAISE EXCEPTION 'Refus automatique : %', coalesce(res->>'rejection_reason', 'inconnu'); END IF;
      v_msg := 'L''artisan a accepté votre demande.';
    ELSIF p_action = 'ARTISAN_ON_WAY' THEN
      PERFORM public.mark_mission_on_way(m.id_mission); v_msg := 'L''artisan est en route.';
    ELSIF p_action = 'ARTISAN_SCAN' THEN
      res := public.start_mission_by_qr(m.qr_code_token, jsonb_build_object('lat', v_lat, 'lng', v_lng, 'source', 'simulation'));
      IF NOT coalesce((res->>'success')::boolean, false) THEN RAISE EXCEPTION '%', coalesce(res->>'error', 'Scan refusé'); END IF;
      v_msg := 'L''artisan a scanné le code : la mission a démarré.';
    ELSE
      SELECT count(*) INTO v_cnt FROM public.quotes WHERE mission_id = m.id_mission AND status IN ('DRAFT','SENT','VIEWED','ACCEPTED');
      IF v_cnt > 0 THEN RAISE EXCEPTION 'Un devis existe déjà pour cette mission'; END IF;
      SELECT 'DEV-' || to_char(now(),'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0') INTO v_num FROM public.quotes WHERE quote_number LIKE 'DEV-' || to_char(now(),'YYYY') || '-%';
      INSERT INTO public.quotes (mission_id, artisan_id, quote_number, status, valid_until, subtotal_labor, subtotal_materials, subtotal_equipment, travel_fee, tax_rate, tax_amount, total_amount, notes)
      VALUES (m.id_mission, v_artisan, v_num, 'DRAFT', current_date + 7, 15000, 0, 0, 0, 18, 2700, 17700, 'Devis généré par la simulation de test')
      RETURNING id_quote INTO qid;
      INSERT INTO public.quote_lines (quote_id, line_type, description, quantity, unit, unit_price, total_price, category_id, sort_order)
      VALUES (qid, 'LABOR', 'Main d''œuvre (simulation)', 1, 'forfait', 15000, 15000, m.category_id, 0);
      PERFORM public.update_quote_status(qid, 'SENT', NULL);
      v_msg := 'L''artisan vous a envoyé un devis.';
    END IF;
    PERFORM set_config('request.jwt.claim.sub', coalesce(prev_sub, ''), true);
    PERFORM set_config('request.jwt.claims', coalesce(prev_claims, ''), true);
  EXCEPTION WHEN OTHERS THEN
    v_err := SQLERRM;
    PERFORM set_config('request.jwt.claim.sub', coalesce(prev_sub, ''), true);
    PERFORM set_config('request.jwt.claims', coalesce(prev_claims, ''), true);
    INSERT INTO docs.test_sim_log (tester_id, run_id, mission_id, artisan_id, action, origin, ok, detail) VALUES (p_tester, p_run, m.id_mission, v_artisan, p_action, p_origin, false, v_err);
    RETURN jsonb_build_object('ok', false, 'error', 'L''action n''a pas pu être réalisée : ' || v_err);
  END;
  INSERT INTO docs.test_sim_log (tester_id, run_id, mission_id, artisan_id, action, origin, ok) VALUES (p_tester, p_run, m.id_mission, v_artisan, p_action, p_origin, true);
  RETURN jsonb_build_object('ok', true, 'message', v_msg);
END $fn$;
REVOKE ALL ON FUNCTION docs._sim_exec(uuid,text,uuid,text) FROM PUBLIC, anon, authenticated;

-- Bouton « Simuler » du portail : l'action vient de la balise de l'étape, jamais du client
CREATE OR REPLACE FUNCTION public.portal_simulate(p_token text, p_run_id uuid, p_position int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','admin','docs','pg_temp' AS $fn$
DECLARE t docs.test_testers%ROWTYPE; v_md text; v_action text; v_cs text;
BEGIN
  t := admin._portal_tester(p_token);
  SELECT rs.action_md, c.status INTO v_md, v_cs
    FROM docs.test_run_steps rs JOIN docs.test_runs r ON r.id_run = rs.run_id JOIN docs.test_campaigns c ON c.id_campaign = r.campaign_id
   WHERE r.id_run = p_run_id AND r.tester_id = t.id_tester AND rs.position = p_position;
  IF v_md IS NULL THEN RAISE EXCEPTION 'Étape introuvable' USING ERRCODE = 'P0002'; END IF;
  IF v_cs <> 'ACTIVE' THEN RAISE EXCEPTION 'La campagne n''est pas en cours' USING ERRCODE = '22023'; END IF;
  v_action := substring(v_md from '\[\[sim:([A-Z_]+)\]\]');
  IF v_action IS NULL THEN RAISE EXCEPTION 'Aucune action sur cette étape' USING ERRCODE = '22023'; END IF;
  RETURN docs._sim_exec(t.id_tester, v_action, p_run_id, 'BUTTON');
END $fn$;
GRANT EXECUTE ON FUNCTION public.portal_simulate(text,uuid,int) TO anon, authenticated, service_role;

-- Actions automatiques quand le testeur valide le scénario
CREATE OR REPLACE FUNCTION docs._trg_run_after_actions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public','docs','pg_temp' AS $fn$
DECLARE r record;
BEGIN
  FOR r IN SELECT substring(action_md from '\[\[after:([A-Z_]+)\]\]') AS a FROM docs.test_run_steps
            WHERE run_id = NEW.id_run AND action_md LIKE '%[[after:%' ORDER BY position LOOP
    BEGIN
      PERFORM docs._sim_exec(NEW.tester_id, r.a, NEW.id_run, 'AUTO');
    EXCEPTION WHEN OTHERS THEN RAISE WARNING 'after_action: %', SQLERRM;
    END;
  END LOOP;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_run_after_actions ON docs.test_runs;
CREATE TRIGGER trg_run_after_actions AFTER UPDATE OF status ON docs.test_runs
  FOR EACH ROW WHEN (NEW.status = 'PASSED' AND OLD.status IS DISTINCT FROM 'PASSED')
  EXECUTE FUNCTION docs._trg_run_after_actions();
NOTIFY pgrst, 'reload schema';
COMMIT;
