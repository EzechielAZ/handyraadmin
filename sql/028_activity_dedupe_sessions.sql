-- 028 : alertes d'activité — ignore les reprises de session (arrière-plan -> retour en moins de 5 min)
BEGIN;

-- 1) _activity : ajoute l'identifiant utilisateur dans la charge utile
CREATE OR REPLACE FUNCTION docs._activity(p_event text, p_user uuid, p_summary text, p_details jsonb DEFAULT '{}'::jsonb, p_path text DEFAULT '/users')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','extensions','net','pg_temp' AS $$
DECLARE m text; u record; payload jsonb;
BEGIN
  m := docs._activity_mode(p_event);
  IF m = 'off' THEN RETURN; END IF;
  SELECT full_name, lower(user_role) AS role, phone_number INTO u FROM public.users WHERE id_user = p_user;
  payload := jsonb_build_object('event', p_event, 'uid', p_user, 'who', COALESCE(u.full_name, 'Utilisateur'), 'summary', p_summary, 'path', p_path, 'at', now(),
    'details', COALESCE(p_details, '{}'::jsonb) || jsonb_build_object('Rôle', COALESCE(u.role, '—'), 'Téléphone', COALESCE(NULLIF(u.phone_number,''), '—')));
  IF m = 'instant' THEN PERFORM docs._notify_admin('ACTIVITY', payload);
  ELSE INSERT INTO docs.activity_queue (payload) VALUES (payload); END IF;
EXCEPTION WHEN OTHERS THEN RAISE WARNING 'activity %: %', p_event, SQLERRM;
END $$;

-- 2) Sessions : pas de « connexion » si la session précédente vient de se terminer (reprise)
CREATE OR REPLACE FUNCTION docs._trg_act_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE dur int; ev text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM public.user_online_sessions s WHERE s.user_id = NEW.user_id AND s.id_session <> NEW.id_session) THEN
      PERFORM docs._activity('first_open', NEW.user_id, 'Ouvre l''application pour la première fois');
    ELSIF NOT EXISTS (SELECT 1 FROM public.user_online_sessions s WHERE s.user_id = NEW.user_id AND s.id_session <> NEW.id_session
                        AND COALESCE(s.ended_at, s.last_heartbeat_at, s.started_at) > NEW.started_at - interval '5 minutes') THEN
      PERFORM docs._activity('login', NEW.user_id, 'Ouvre l''application après une absence');
    END IF;
  ELSIF OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL THEN
    dur := COALESCE(NEW.duration_seconds, extract(epoch FROM NEW.ended_at - NEW.started_at)::int);
    ev := CASE WHEN upper(COALESCE(NEW.closed_reason,'')) ~ 'LOGOUT|SIGN.?OUT|DECONN' THEN 'logout' ELSE 'app_left' END;
    PERFORM docs._activity(ev, NEW.user_id, CASE WHEN ev = 'logout' THEN 'Déconnecté' ELSE 'A quitté l''application' END || ' · ' || docs._fmt_dur(dur),
      jsonb_build_object('Durée de session', docs._fmt_dur(dur), 'Motif', COALESCE(NEW.closed_reason, '—')));
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW; END $$;

-- 3) Résumé : retire les « app quittée » suivis d'un retour dans les 5 minutes
CREATE OR REPLACE FUNCTION docs.activity_flush() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','extensions','net','pg_temp' AS $$
DECLARE items jsonb; ids uuid[];
BEGIN
  SELECT array_agg(id) INTO ids FROM (SELECT id FROM docs.activity_queue WHERE sent_at IS NULL ORDER BY created_at LIMIT 100) q;
  IF ids IS NULL THEN RETURN 0; END IF;
  SELECT jsonb_agg(payload ORDER BY created_at) INTO items
    FROM docs.activity_queue
   WHERE id = ANY(ids)
     AND NOT (payload->>'event' = 'app_left' AND payload ? 'uid' AND EXISTS (
           SELECT 1 FROM public.user_online_sessions s
            WHERE s.user_id = (payload->>'uid')::uuid
              AND s.started_at >  (payload->>'at')::timestamptz - interval '10 seconds'
              AND s.started_at <= (payload->>'at')::timestamptz + interval '5 minutes'));
  IF items IS NOT NULL THEN
    PERFORM docs._notify_admin('ACTIVITY_DIGEST', jsonb_build_object('items', items, 'count', jsonb_array_length(items)));
  END IF;
  UPDATE docs.activity_queue SET sent_at = now() WHERE id = ANY(ids);
  DELETE FROM docs.activity_queue WHERE sent_at < now() - interval '30 days';
  RETURN COALESCE(jsonb_array_length(items), 0);
END $$;
REVOKE ALL ON FUNCTION docs.activity_flush() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
