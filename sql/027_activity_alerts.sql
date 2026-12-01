-- 027 : alertes d'activité pour l'équipe (connexions, missions, recherches, recharges, KYC, litiges…)
-- Réglage unique dans app_settings : clé 'admin_activity_alerts'. Mode par événement : instant | digest | off.
-- instant = e-mail immédiat ; digest = regroupé toutes les 15 min ; off = désactivé.
BEGIN;

-- 1) Réglage
DO $$
DECLARE t text; c text; dom text;
  v text := '{"enabled":true,"events":{"signup":"instant","first_open":"instant","login":"digest","logout":"digest","app_left":"digest","mission_created":"instant","first_task":"instant","search":"digest","wallet_deposit":"instant","kyc_submitted":"instant","dispute":"instant","subscription_paid":"instant"}}';
BEGIN
  BEGIN
    INSERT INTO public.app_setting_domains (code, label, description, sort_order, is_active)
    VALUES ('ALERTS', 'Alertes admin', 'Notifications d''activité envoyées à l''équipe', 90, true) ON CONFLICT (code) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'domaine ALERTS non créé : %', SQLERRM; END;
  IF EXISTS (SELECT 1 FROM public.app_settings WHERE setting_key = 'admin_activity_alerts') THEN RETURN; END IF;
  SELECT data_type INTO t FROM information_schema.columns WHERE table_schema='public' AND table_name='app_settings' AND column_name='setting_value';
  c := CASE WHEN t IN ('jsonb','json') THEN t ELSE 'text' END;
  SELECT code INTO dom FROM public.app_setting_domains WHERE code = 'ALERTS';
  IF dom IS NULL THEN SELECT code INTO dom FROM public.app_setting_domains ORDER BY sort_order LIMIT 1; END IF;
  EXECUTE format('INSERT INTO public.app_settings (setting_key, setting_value, description, setting_label, setting_domain) VALUES ($1, $2::%s, $3, $4, $5)', c)
    USING 'admin_activity_alerts', v, 'Alertes e-mail à l''équipe. events.<nom> = instant | digest | off ; enabled = interrupteur général.', 'Alertes d''activité (admin)', dom;
END $$;

-- 2) File d'attente du digest
CREATE TABLE IF NOT EXISTS docs.activity_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_activity_queue_unsent ON docs.activity_queue (created_at) WHERE sent_at IS NULL;
REVOKE ALL ON docs.activity_queue FROM PUBLIC, anon, authenticated;

-- 3) Outils
CREATE OR REPLACE FUNCTION docs._activity_mode(p_event text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE v jsonb; m text;
BEGIN
  SELECT setting_value::text::jsonb INTO v FROM public.app_settings WHERE setting_key = 'admin_activity_alerts';
  IF v IS NULL THEN RETURN 'off'; END IF;
  IF jsonb_typeof(v) = 'string' THEN v := (v #>> '{}')::jsonb; END IF;
  IF NOT COALESCE((v->>'enabled')::boolean, true) THEN RETURN 'off'; END IF;
  m := lower(COALESCE(v->'events'->>p_event, 'off'));
  RETURN CASE WHEN m IN ('instant','digest') THEN m ELSE 'off' END;
EXCEPTION WHEN OTHERS THEN RETURN 'off';
END $$;

CREATE OR REPLACE FUNCTION docs._fmt_dur(p int) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p IS NULL THEN '—' WHEN p < 60 THEN p || ' s'
              WHEN p < 3600 THEN (p/60) || ' min ' || lpad((p%60)::text, 2, '0') || ' s'
              ELSE (p/3600) || ' h ' || lpad(((p%3600)/60)::text, 2, '0') || ' min' END
$$;

CREATE OR REPLACE FUNCTION docs._is_paid(p text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT upper(coalesce(p,'')) IN ('COMPLETED','SUCCESS','SUCCEEDED','SUCCESSFUL','PAID','APPROVED','CONFIRMED')
$$;

CREATE OR REPLACE FUNCTION docs._activity(p_event text, p_user uuid, p_summary text, p_details jsonb DEFAULT '{}'::jsonb, p_path text DEFAULT '/users')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','extensions','net','pg_temp' AS $$
DECLARE m text; u record; payload jsonb;
BEGIN
  m := docs._activity_mode(p_event);
  IF m = 'off' THEN RETURN; END IF;
  SELECT full_name, lower(user_role) AS role, phone_number INTO u FROM public.users WHERE id_user = p_user;
  payload := jsonb_build_object('event', p_event, 'who', COALESCE(u.full_name, 'Utilisateur'), 'summary', p_summary, 'path', p_path, 'at', now(),
    'details', COALESCE(p_details, '{}'::jsonb) || jsonb_build_object('Rôle', COALESCE(u.role, '—'), 'Téléphone', COALESCE(NULLIF(u.phone_number,''), '—')));
  IF m = 'instant' THEN PERFORM docs._notify_admin('ACTIVITY', payload);
  ELSE INSERT INTO docs.activity_queue (payload) VALUES (payload); END IF;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'activity %: %', p_event, SQLERRM;
END $$;

-- 4) Déclencheurs (jamais bloquants)
-- Inscription
CREATE OR REPLACE FUNCTION docs._trg_act_signup() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  PERFORM docs._activity('signup', NEW.id_user, 'Nouveau compte ' || lower(NEW.user_role), jsonb_build_object('E-mail', COALESCE(NEW.email, '—')));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_signup ON public.users;
CREATE TRIGGER trg_act_signup AFTER INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION docs._trg_act_signup();

-- Sessions : connexion / première ouverture / déconnexion / app quittée + durée
CREATE OR REPLACE FUNCTION docs._trg_act_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE dur int; ev text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_online_sessions s WHERE s.user_id = NEW.user_id AND s.id_session <> NEW.id_session) THEN
      PERFORM docs._activity('first_open', NEW.user_id, 'Ouvre l''application pour la première fois');
    ELSE
      PERFORM docs._activity('login', NEW.user_id, 'Connecté à l''application');
    END IF;
  ELSIF OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL THEN
    dur := COALESCE(NEW.duration_seconds, extract(epoch FROM NEW.ended_at - NEW.started_at)::int);
    ev := CASE WHEN upper(COALESCE(NEW.closed_reason,'')) ~ 'LOGOUT|SIGN.?OUT|DECONN' THEN 'logout' ELSE 'app_left' END;
    PERFORM docs._activity(ev, NEW.user_id, CASE WHEN ev = 'logout' THEN 'Déconnecté' ELSE 'A quitté l''application' END || ' · ' || docs._fmt_dur(dur),
      jsonb_build_object('Durée de session', docs._fmt_dur(dur), 'Motif', COALESCE(NEW.closed_reason, '—')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_session_ins ON public.user_online_sessions;
CREATE TRIGGER trg_act_session_ins AFTER INSERT ON public.user_online_sessions FOR EACH ROW EXECUTE FUNCTION docs._trg_act_session();
DROP TRIGGER IF EXISTS trg_act_session_end ON public.user_online_sessions;
CREATE TRIGGER trg_act_session_end AFTER UPDATE OF ended_at ON public.user_online_sessions FOR EACH ROW EXECUTE FUNCTION docs._trg_act_session();

-- Missions : création, première mission, litige
CREATE OR REPLACE FUNCTION docs._trg_act_mission_ins() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE cat text;
BEGIN
  SELECT name INTO cat FROM public.categories WHERE id_category = NEW.category_id;
  PERFORM docs._activity('mission_created', NEW.client_id, COALESCE(NULLIF(NEW.title,''), left(NEW.description, 90)),
    jsonb_build_object('Catégorie', COALESCE(cat,'—'), 'Type', NEW.mission_type, 'Mode', COALESCE(NEW.mission_mode,'—'),
      'Prix estimé', COALESCE(NEW.estimated_price::text, '—'), 'Statut', NEW.status), '/missions');
  IF NOT EXISTS (SELECT 1 FROM public.missions m WHERE m.client_id = NEW.client_id AND m.id_mission <> NEW.id_mission) THEN
    PERFORM docs._activity('first_task', NEW.client_id, 'Crée sa toute première mission', jsonb_build_object('Catégorie', COALESCE(cat,'—')), '/missions');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_mission_ins ON public.missions;
CREATE TRIGGER trg_act_mission_ins AFTER INSERT ON public.missions FOR EACH ROW EXECUTE FUNCTION docs._trg_act_mission_ins();

CREATE OR REPLACE FUNCTION docs._trg_act_mission_upd() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  IF NEW.status = 'COMPLETED' AND OLD.status IS DISTINCT FROM 'COMPLETED' AND NEW.artisan_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.missions m WHERE m.artisan_id = NEW.artisan_id AND m.status = 'COMPLETED' AND m.id_mission <> NEW.id_mission) THEN
    PERFORM docs._activity('first_task', NEW.artisan_id, 'Termine sa toute première mission', jsonb_build_object('Mission', COALESCE(NULLIF(NEW.title,''), left(NEW.description, 60))), '/missions');
  END IF;
  IF (COALESCE(NEW.quality_dispute,false) AND NOT COALESCE(OLD.quality_dispute,false)) OR (NEW.status = 'INCIDENT' AND OLD.status IS DISTINCT FROM 'INCIDENT') THEN
    PERFORM docs._activity('dispute', NEW.client_id, 'Litige ouvert sur une mission',
      jsonb_build_object('Mission', COALESCE(NULLIF(NEW.title,''), left(NEW.description, 60)), 'Statut', NEW.status), '/missions');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_mission_upd ON public.missions;
CREATE TRIGGER trg_act_mission_upd AFTER UPDATE OF status, quality_dispute ON public.missions FOR EACH ROW EXECUTE FUNCTION docs._trg_act_mission_upd();

-- Recherches (avec le flow)
CREATE OR REPLACE FUNCTION docs._trg_act_search() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE cat text;
BEGIN
  SELECT name INTO cat FROM public.categories WHERE id_category = NEW.category_id;
  PERFORM docs._activity('search', COALESCE(NEW.user_id, NEW.user_uuid), COALESCE(NULLIF(NEW.query,''), cat, '(sans texte)'),
    jsonb_build_object('Flow', COALESCE(NEW.search_type::text,'—'), 'Filtre', COALESCE(NEW.filter::text,'—'), 'Catégorie', COALESCE(cat,'—'),
      'Résultats', COALESCE(NEW.results_count::text,'—')));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_search ON public.search_history;
CREATE TRIGGER trg_act_search AFTER INSERT ON public.search_history FOR EACH ROW EXECUTE FUNCTION docs._trg_act_search();

-- Recharge de portefeuille
CREATE OR REPLACE FUNCTION docs._trg_act_deposit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  IF docs._is_paid(NEW.status) AND (TG_OP = 'INSERT' OR NOT docs._is_paid(OLD.status)) THEN
    PERFORM docs._activity('wallet_deposit', NEW.user_id, 'Recharge de ' || COALESCE(NEW.amount::text,'?') || ' FCFA',
      jsonb_build_object('Montant', COALESCE(NEW.amount::text,'—'), 'Moyen', COALESCE(NEW.payment_method::text,'—'), 'Réseau', COALESCE(NEW.network::text,'—'), 'Réf.', COALESCE(NEW.transaction_ref,'—')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_deposit ON public.wallet_deposits;
CREATE TRIGGER trg_act_deposit AFTER INSERT OR UPDATE OF status ON public.wallet_deposits FOR EACH ROW EXECUTE FUNCTION docs._trg_act_deposit();

-- KYC soumis (passage au statut SUBMITTED)
CREATE OR REPLACE FUNCTION docs._trg_act_kyc() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  IF NEW.status = 'SUBMITTED' AND OLD.status IS DISTINCT FROM 'SUBMITTED' THEN
    PERFORM docs._activity('kyc_submitted', NEW.artisan_id, 'A soumis son dossier KYC (tentative ' || NEW.attempt_number || ')',
      jsonb_build_object('Pièce', COALESCE(NEW.identity_doc_type,'—'), 'Tentative', NEW.attempt_number), '/artisans');
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_kyc ON public.kyc_submissions;
CREATE TRIGGER trg_act_kyc AFTER UPDATE OF status ON public.kyc_submissions FOR EACH ROW EXECUTE FUNCTION docs._trg_act_kyc();

-- Litiges : signalements et litiges artisan
CREATE OR REPLACE FUNCTION docs._trg_act_report() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE rn text;
BEGIN
  SELECT full_name INTO rn FROM public.users WHERE id_user = NEW.reported_id;
  PERFORM docs._activity('dispute', NEW.reporter_id, 'Signalement : ' || COALESCE(NEW.reason_type::text,'—'),
    jsonb_build_object('Signalé', COALESCE(rn,'—'), 'Détail', COALESCE(left(NEW.description, 200),'—')), '/users');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_report ON public.reports;
CREATE TRIGGER trg_act_report AFTER INSERT ON public.reports FOR EACH ROW EXECUTE FUNCTION docs._trg_act_report();

CREATE OR REPLACE FUNCTION docs._trg_act_artisan_dispute() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  PERFORM docs._activity('dispute', NEW.artisan_id, 'Litige artisan ouvert',
    jsonb_build_object('Poids', COALESCE(NEW.dispute_weight::text,'—'), 'Arbitrage', COALESCE(NEW.arbitration_status::text,'—'), 'Consécutif', COALESCE(NEW.is_consecutive::text,'—')), '/artisans');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_artisan_dispute ON public.artisan_disputes;
CREATE TRIGGER trg_act_artisan_dispute AFTER INSERT ON public.artisan_disputes FOR EACH ROW EXECUTE FUNCTION docs._trg_act_artisan_dispute();

-- Abonnement payé
CREATE OR REPLACE FUNCTION docs._trg_act_subpay() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
BEGIN
  IF docs._is_paid(NEW.status) AND (TG_OP = 'INSERT' OR NOT docs._is_paid(OLD.status)) THEN
    PERFORM docs._activity('subscription_paid', NEW.artisan_id, 'Abonnement payé : ' || COALESCE(NEW.amount::text,'?') || ' FCFA',
      jsonb_build_object('Montant', COALESCE(NEW.amount::text,'—'), 'Moyen', COALESCE(NEW.payment_method::text,'—')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;
DROP TRIGGER IF EXISTS trg_act_subpay ON public.subscription_payments;
CREATE TRIGGER trg_act_subpay AFTER INSERT OR UPDATE OF status ON public.subscription_payments FOR EACH ROW EXECUTE FUNCTION docs._trg_act_subpay();

-- 5) Digest toutes les 15 minutes
CREATE OR REPLACE FUNCTION docs.activity_flush() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','extensions','net','pg_temp' AS $$
DECLARE items jsonb; ids uuid[];
BEGIN
  SELECT jsonb_agg(payload ORDER BY created_at), array_agg(id) INTO items, ids
    FROM (SELECT * FROM docs.activity_queue WHERE sent_at IS NULL ORDER BY created_at LIMIT 100) q;
  IF items IS NULL THEN RETURN 0; END IF;
  PERFORM docs._notify_admin('ACTIVITY_DIGEST', jsonb_build_object('items', items, 'count', jsonb_array_length(items)));
  UPDATE docs.activity_queue SET sent_at = now() WHERE id = ANY(ids);
  DELETE FROM docs.activity_queue WHERE sent_at < now() - interval '30 days';
  RETURN jsonb_array_length(items);
END $$;
REVOKE ALL ON FUNCTION docs.activity_flush() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule('activity-digest') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'activity-digest');
SELECT cron.schedule('activity-digest', '*/15 * * * *', 'select docs.activity_flush()');

NOTIFY pgrst, 'reload schema';
COMMIT;
