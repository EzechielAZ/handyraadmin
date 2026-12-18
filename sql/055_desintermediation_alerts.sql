-- 055 : alertes de désintermédiation (échanges hors plateforme)
-- Table existante public.desintermediation_alerts (vide, sans déclencheur) étendue + déclencheurs.
--  * Détection à chaque message chat (INSERT ou modification du texte) : coordonnées, e-mails, liens,
--    réseaux sociaux, demandes de contact, paiement hors plateforme, évitement de commission, rendez-vous.
--  * Détection de comportement (cron horaire) : échanges/appels client-artisan sans aucune mission ensuite.
--  * Notification via le système d'alertes admin existant (docs._activity) : HIGH = e-mail immédiat,
--    MEDIUM = digest 15 min, LOW = liste seulement.
--  * RPC admin : admin.desinter_overview / desinter_list / desinter_review. Permissions
--    view_desintermediation / manage_desintermediation.
-- Appliqué via la migration Supabase "desintermediation_alerts".

-- 1) Table -------------------------------------------------------------------------------
ALTER TABLE public.desintermediation_alerts
  ALTER COLUMN message_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS conversation_id uuid,
  ADD COLUMN IF NOT EXISTS counterparty_id uuid,
  ADD COLUMN IF NOT EXISTS excerpt text,
  ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS pair_key text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.desintermediation_alerts DROP CONSTRAINT IF EXISTS desintermediation_alerts_trigger_type_check;
ALTER TABLE public.desintermediation_alerts ADD CONSTRAINT desintermediation_alerts_trigger_type_check
  CHECK (trigger_type::text = ANY (ARRAY['PHONE_NUMBER','EXTERNAL_LINK','KEYWORDS','EMAIL','SOCIAL_HANDLE','CONTACT_REQUEST',
    'PAYMENT_OFFPLATFORM','OFFPLATFORM_MEETING','NO_MISSION_AFTER_CONTACT']));

CREATE UNIQUE INDEX IF NOT EXISTS uq_desinter_msg_type ON public.desintermediation_alerts (message_id, trigger_type) WHERE message_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_desinter_pair ON public.desintermediation_alerts (pair_key) WHERE trigger_type = 'NO_MISSION_AFTER_CONTACT';
CREATE INDEX IF NOT EXISTS idx_desinter_created ON public.desintermediation_alerts (created_at DESC);

-- 2) Réglages ------------------------------------------------------------------------------
DO $$
DECLARE dom text; v jsonb;
BEGIN
  SELECT code INTO dom FROM public.app_setting_domains WHERE code = 'ALERTS';
  IF dom IS NULL THEN SELECT code INTO dom FROM public.app_setting_domains ORDER BY sort_order LIMIT 1; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.app_settings WHERE setting_key = 'desintermediation_config') THEN
    INSERT INTO public.app_settings (setting_key, setting_value, description, setting_label, setting_domain)
    VALUES ('desintermediation_config',
      '{"enabled":true,"min_messages":10,"min_calls":2,"min_call_seconds":60,"wait_days":3}',
      'Désintermédiation : enabled = interrupteur général ; comportement = alerte si ≥ min_messages messages ou ≥ min_calls appels (≥ min_call_seconds s) entre un client et un artisan, sans aucune mission après wait_days jours.',
      'Alertes de désintermédiation', dom);
  END IF;
  -- modes de notification par sévérité dans le réglage des alertes d'activité existant
  SELECT setting_value::jsonb INTO v FROM public.app_settings WHERE setting_key = 'admin_activity_alerts';
  IF v IS NOT NULL THEN
    IF jsonb_typeof(v) = 'string' THEN v := (v #>> '{}')::jsonb; END IF;
    IF v->'events'->'desinter_high' IS NULL THEN v := jsonb_set(v, '{events,desinter_high}', '"instant"', true); END IF;
    IF v->'events'->'desinter_medium' IS NULL THEN v := jsonb_set(v, '{events,desinter_medium}', '"digest"', true); END IF;
    UPDATE public.app_settings SET setting_value = v::text WHERE setting_key = 'admin_activity_alerts';
  END IF;
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'réglages désintermédiation : %', SQLERRM;
END $$;

CREATE OR REPLACE FUNCTION public.desinter_cfg() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v jsonb; d jsonb := '{"enabled":true,"min_messages":10,"min_calls":2,"min_call_seconds":60,"wait_days":3}'::jsonb;
BEGIN
  SELECT setting_value::jsonb INTO v FROM public.app_settings WHERE setting_key = 'desintermediation_config';
  IF v IS NOT NULL AND jsonb_typeof(v) = 'string' THEN v := (v #>> '{}')::jsonb; END IF;
  RETURN d || COALESCE(v, '{}'::jsonb);
EXCEPTION WHEN OTHERS THEN RETURN d;
END $$;

-- 3) Détection de texte ----------------------------------------------------------------------
-- Normalisation : minuscules, accents retirés, apostrophes droites. d = texte avec les chiffres recollés
-- (« 01 97 12 34 56 », « 01.97.12.34.56 » → 0197123456).
CREATE OR REPLACE FUNCTION public.desinter_scan(p_text text)
RETURNS TABLE (trigger_type text, severity text, rule text, excerpt text)
LANGUAGE plpgsql IMMUTABLE AS $f$
DECLARE t text; d text; r record; hit text;
BEGIN
  IF p_text IS NULL OR btrim(p_text) = '' THEN RETURN; END IF;
  t := translate(replace(lower(p_text), '’', ''''), 'àâäáãéèêëíìîïóòôöõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
  d := regexp_replace(t, '(?<=\d)[\s.,\-_/()]+(?=\d)', '', 'g');
  FOR r IN SELECT * FROM (VALUES
    -- coordonnées
    ('PHONE_NUMBER','HIGH','indicatif_pays',true,  '(?:\+|(?<!\d)00)\d{9,15}'),
    ('PHONE_NUMBER','HIGH','numero_229',true,      '(?<!\d)229\d{8,10}(?!\d)'),
    ('PHONE_NUMBER','HIGH','format_01',true,       '(?<!\d)01\d{8}(?!\d)'),
    ('PHONE_NUMBER','HIGH','huit_chiffres',true,   '(?<!\d)[4-9]\d{7}(?!\d)(?!\s*(?:f\y|fcfa|cfa|xof|franc))'),
    ('PHONE_NUMBER','HIGH','chiffres_en_lettres',false, '(?:\y(?:zero|un|deux|trois|quatre|cinq|six|sept|huit|neuf)\y[\s,.\-]*){7,}'),
    ('EMAIL','HIGH','email',false,                 '[a-z0-9._%+\-]{2,}\s*(?:@|\(at\)|\[at\]|\yarobase\y)\s*[a-z0-9\-]{2,}(?:\s*(?:\.|\(dot\)|\ypoint\y)\s*[a-z]{2,})+'),
    ('EXTERNAL_LINK','HIGH','lien_messagerie',false,'(?:wa\.me|t\.me|chat\.whatsapp\.com|m\.me)/?\S*'),
    ('EXTERNAL_LINK','MEDIUM','lien_externe',false,'(?:https?://|\ywww\.)(?!\S*handyra\.app)\S+'),
    ('SOCIAL_HANDLE','MEDIUM','reseau_social',false,'\y(?:whatsapp|watsap|whatsap|wtsp|telegram|messenger|snap(?:chat)?|insta(?:gram)?|facebook|tiktok)\y'),
    -- demande / offre de contact
    ('CONTACT_REQUEST','MEDIUM','demande_numero',false,'\y(?:donne(?:z)?|envoie(?:z)?|passe(?:z)?|file(?:z)?|laisse(?:z)?)[\s\-]*(?:moi)?\s+(?:ton|votre|ta|tes)\s+(?:num(?:ero)?|contact|whatsapp|watsap|mail|email|adresse|tel(?:ephone)?)\y'),
    ('CONTACT_REQUEST','MEDIUM','offre_numero',false,'\y(?:mon|notre)\s+(?:num(?:ero)?|contact|whatsapp|watsap|tel(?:ephone)?)\y'),
    ('CONTACT_REQUEST','MEDIUM','appelle_moi',false,'\yappelle(?:z)?[\s\-]*moi\y'),
    ('CONTACT_REQUEST','MEDIUM','ecris_moi_prive',false,'\yecris(?:ez)?[\s\-]*moi\s+(?:en\s+prive|sur|en\s+dm)\y'),
    -- paiement hors plateforme / évitement de commission
    ('PAYMENT_OFFPLATFORM','HIGH','paiement_direct',false,'\y(?:paye(?:z|r)?|regle(?:z|r)?|verse(?:z|r)?|envoie(?:z|r)?|donne(?:z|r)?)[\s\-]*(?:moi\s+)?(?:l''argent\s+)?(?:directement|en\s+direct|en\s+cash|cash|main\s+a\s+main|en\s+main\s+propre)\y'),
    ('PAYMENT_OFFPLATFORM','MEDIUM','cash_main_a_main',false,'\y(?:en\s+cash|main\s+a\s+main|de\s+la\s+main\s+a\s+la\s+main|en\s+main\s+propre)\y'),
    ('PAYMENT_OFFPLATFORM','HIGH','evite_commission',false,'\y(?:sans|pas\s+de|evite(?:r|z)?|eviter\s+les?|zappe(?:r|z)?|contourne(?:r|z)?)\s+(?:les?\s+)?(?:frais|commissions?)\y'),
    ('PAYMENT_OFFPLATFORM','HIGH','hors_plateforme',false,'\y(?:sans\s+passer\s+par|en\s+dehors\s+de|hors\s+de|hors)\s+(?:l''\s*|la\s+|le\s+)?(?:app(?:li(?:cation)?)?|handyra|plateforme)\y'),
    ('PAYMENT_OFFPLATFORM','HIGH','mobile_money_direct',false,'(?:mobile\s*money|\ymomo\y|\ymoov\y|\ymtn\y|celtiis|flooz).{0,40}(?:sur\s+mon|a\s+ce\s+num|mon\s+num|directement|en\s+direct)|(?:sur\s+mon|a\s+ce\s+num|mon\s+num|directement|en\s+direct).{0,40}(?:mobile\s*money|\ymomo\y|\ymoov\y|\ymtn\y|celtiis|flooz)'),
    -- accord / rendez-vous en dehors
    ('OFFPLATFORM_MEETING','MEDIUM','accord_direct',false,'\y(?:entre\s+nous|sans\s+intermediaire|en\s+direct\s+avec\s+moi|directement\s+avec\s+moi|traitons?\s+(?:ca|cela)\s+(?:en\s+)?direct|on\s+s''arrange|arrangeons[\s\-]*nous|quitt(?:e|er|ons)\s+(?:l''|la\s+)?(?:app|application|plateforme))\y'),
    ('OFFPLATFORM_MEETING','LOW','rendez_vous',false,'\yon\s+se\s+(?:voit|retrouve)\y|\ypasse(?:z)?\s+chez\s+moi\y')
  ) AS v(ty, sev, rl, on_d, rx) LOOP
    hit := substring(CASE WHEN r.on_d THEN d ELSE t END FROM r.rx);
    IF hit IS NOT NULL THEN
      trigger_type := r.ty; severity := r.sev; rule := r.rl; excerpt := left(hit, 120);
      RETURN NEXT;
    END IF;
  END LOOP;
END $f$;

-- 4) Déclencheur sur les messages (jamais bloquant) -------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_desinter_chat() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE r record; n int;
BEGIN
  IF NEW.is_deleted IS TRUE OR COALESCE(NEW.message_type, 'TEXT') <> 'TEXT' OR NEW.content IS NULL OR NEW.sender_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.content IS NOT DISTINCT FROM OLD.content THEN RETURN NEW; END IF;
  END IF;
  IF NOT COALESCE((public.desinter_cfg()->>'enabled')::boolean, true) THEN RETURN NEW; END IF;

  FOR r IN
    SELECT s.trigger_type AS ty,
           (array_agg(s.severity ORDER BY CASE s.severity WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END))[1] AS sev,
           (array_agg(s.excerpt ORDER BY CASE s.severity WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END))[1] AS ex,
           array_agg(s.rule) AS rules
    FROM public.desinter_scan(NEW.content) s GROUP BY s.trigger_type
  LOOP
    INSERT INTO public.desintermediation_alerts
      (message_id, user_id, counterparty_id, conversation_id, trigger_type, severity_level, excerpt, details)
    VALUES (NEW.id_message, NEW.sender_id, NEW.receiver_id, NEW.conversation_id, r.ty, r.sev, r.ex,
            jsonb_build_object('rules', r.rules, 'source', lower(TG_OP)))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 1 AND r.sev IN ('HIGH', 'MEDIUM') THEN
      PERFORM docs._activity('desinter_' || lower(r.sev), NEW.sender_id,
        'Désintermédiation possible (' || r.ty || ')',
        jsonb_build_object('Type', r.ty, 'Sévérité', r.sev, 'Règles', array_to_string(r.rules, ', ')),
        '/desintermediation');
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO public.trigger_error_logs (trigger_name, error_message, user_id) VALUES ('trg_desinter_chat', SQLERRM, NEW.sender_id);
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_desinter_chat ON public.chat_messages_logs;
CREATE TRIGGER trg_desinter_chat AFTER INSERT OR UPDATE OF content ON public.chat_messages_logs
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_chat();

-- 5) Comportement : échanges / appels client-artisan sans aucune mission ----------------------
CREATE OR REPLACE FUNCTION public.desinter_scan_behaviour(p_notify boolean DEFAULT true) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE cfg jsonb := public.desinter_cfg(); r record; n int; total int := 0; sev text;
  v_msgs int := (cfg->>'min_messages')::int; v_calls int := (cfg->>'min_calls')::int;
  v_secs int := (cfg->>'min_call_seconds')::int; v_days int := (cfg->>'wait_days')::int;
BEGIN
  IF NOT COALESCE((cfg->>'enabled')::boolean, true) THEN RETURN 0; END IF;
  FOR r IN
    WITH msg AS (
      SELECT least(m.sender_id, m.receiver_id) a, greatest(m.sender_id, m.receiver_id) b,
             count(*) FILTER (WHERE COALESCE(m.message_type,'TEXT') = 'TEXT' AND NOT COALESCE(m.is_deleted,false)) msgs,
             min(m.sent_at) first_at, max(m.sent_at) last_at,
             (array_agg(m.id_message ORDER BY m.sent_at DESC))[1] last_msg,
             (array_agg(m.conversation_id ORDER BY m.sent_at DESC))[1] conv
      FROM public.chat_messages_logs m
      WHERE m.sender_id IS NOT NULL AND m.receiver_id IS NOT NULL AND m.sender_id <> m.receiver_id
      GROUP BY 1, 2
    ), cl AS (
      SELECT least(c.caller_id, c.receiver_id) a, greatest(c.caller_id, c.receiver_id) b,
             count(*) FILTER (WHERE c.status IN ('COMPLETED','ACCEPTED') AND COALESCE(c.duration_seconds,0) >= v_secs) calls,
             COALESCE(sum(c.duration_seconds) FILTER (WHERE c.status IN ('COMPLETED','ACCEPTED')),0) call_secs,
             min(c.created_at) first_call
      FROM public.call_logs c WHERE c.caller_id IS NOT NULL AND c.receiver_id IS NOT NULL GROUP BY 1, 2
    ), p AS (
      SELECT COALESCE(msg.a, cl.a) a, COALESCE(msg.b, cl.b) b, COALESCE(msg.msgs,0) msgs, COALESCE(cl.calls,0) calls, COALESCE(cl.call_secs,0) call_secs,
             LEAST(msg.first_at, cl.first_call::timestamptz) first_at, msg.last_at, msg.last_msg, msg.conv
      FROM msg FULL JOIN cl ON cl.a = msg.a AND cl.b = msg.b
    )
    SELECT p.*, CASE WHEN ua.user_role = 'ARTISAN' THEN ua.id_user ELSE ub.id_user END artisan_id,
           CASE WHEN ua.user_role = 'ARTISAN' THEN ub.id_user ELSE ua.id_user END client_id
    FROM p
    JOIN public.users ua ON ua.id_user = p.a
    JOIN public.users ub ON ub.id_user = p.b
    WHERE ((ua.user_role = 'ARTISAN' AND ub.user_role = 'CLIENT') OR (ua.user_role = 'CLIENT' AND ub.user_role = 'ARTISAN'))
      AND (p.msgs >= v_msgs OR p.calls >= v_calls)
      AND p.first_at <= now() - make_interval(days => v_days)
      AND NOT EXISTS (SELECT 1 FROM public.missions mi
                      WHERE ((mi.client_id = p.a AND mi.artisan_id = p.b) OR (mi.client_id = p.b AND mi.artisan_id = p.a))
                        AND mi.created_at >= (p.first_at - interval '1 day')::timestamp)
  LOOP
    sev := CASE WHEN r.msgs >= v_msgs AND r.calls >= v_calls THEN 'HIGH' ELSE 'MEDIUM' END;
    INSERT INTO public.desintermediation_alerts
      (message_id, user_id, counterparty_id, conversation_id, trigger_type, severity_level, pair_key, excerpt, details)
    VALUES (r.last_msg, r.artisan_id, r.client_id, r.conv, 'NO_MISSION_AFTER_CONTACT', sev, r.a::text || ':' || r.b::text,
            r.msgs || ' messages, ' || r.calls || ' appel(s), aucune mission',
            jsonb_build_object('messages', r.msgs, 'calls', r.calls, 'call_seconds', r.call_secs,
                               'first_contact', r.first_at, 'last_contact', r.last_at,
                               'days_without_mission', GREATEST(0, extract(day FROM now() - r.first_at)::int), 'source', 'cron'))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    total := total + n;
    IF n = 1 AND p_notify AND sev = 'HIGH' THEN
      PERFORM docs._activity('desinter_high', r.artisan_id, 'Désintermédiation possible (échanges sans mission)',
        jsonb_build_object('Messages', r.msgs, 'Appels', r.calls, 'Sévérité', sev), '/desintermediation');
    END IF;
  END LOOP;
  RETURN total;
END $$;

REVOKE ALL ON FUNCTION public.desinter_scan(text), public.desinter_cfg(), public.desinter_scan_behaviour(boolean), public.trg_desinter_chat()
  FROM PUBLIC, anon, authenticated;

DO $$ BEGIN
  PERFORM cron.schedule('desinter-behaviour-scan', '7 * * * *', 'select public.desinter_scan_behaviour()');
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'cron désintermédiation non planifié : %', SQLERRM;
END $$;

-- 6) Permissions --------------------------------------------------------------------------------
INSERT INTO admin.permissions (code, grp, label, enforced, locked, sort) VALUES
  ('view_desintermediation',   'Pilotage', 'Voir les alertes de désintermédiation',   true, false, 82),
  ('manage_desintermediation', 'Pilotage', 'Traiter les alertes de désintermédiation', true, false, 83)
ON CONFLICT (code) DO NOTHING;
INSERT INTO admin.role_permissions (role_name, permission)
SELECT r, p FROM unnest(ARRAY['SUPER_ADMIN','ADMIN','MODERATOR']) r, unnest(ARRAY['view_desintermediation','manage_desintermediation']) p
ON CONFLICT DO NOTHING;

-- 7) RPC admin ------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION admin.desinter_overview(p_admin_id uuid, p_days integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_from timestamp; v jsonb;
BEGIN
  PERFORM admin._perm_assert(p_admin_id, ARRAY['view_desintermediation']);
  p_days := greatest(1, least(coalesce(p_days, 30), 180));
  v_from := now() - make_interval(days => p_days);
  SELECT jsonb_build_object(
    'kpis', jsonb_build_object(
      'pending', (SELECT count(*) FROM public.desintermediation_alerts WHERE status = 'PENDING'),
      'pending_high', (SELECT count(*) FROM public.desintermediation_alerts WHERE status = 'PENDING' AND severity_level IN ('HIGH','CRITICAL')),
      'period', (SELECT count(*) FROM public.desintermediation_alerts WHERE created_at >= v_from),
      'confirmed', (SELECT count(*) FROM public.desintermediation_alerts WHERE status = 'CONFIRMED' AND created_at >= v_from),
      'dismissed', (SELECT count(*) FROM public.desintermediation_alerts WHERE status = 'DISMISSED' AND created_at >= v_from),
      'users_flagged', (SELECT count(DISTINCT user_id) FROM public.desintermediation_alerts WHERE created_at >= v_from)),
    'by_type', coalesce((SELECT jsonb_agg(jsonb_build_object('type', trigger_type, 'n', n) ORDER BY n DESC) FROM (
        SELECT trigger_type, count(*) n FROM public.desintermediation_alerts WHERE created_at >= v_from GROUP BY 1) t), '[]'::jsonb),
    'top_users', coalesce((SELECT jsonb_agg(jsonb_build_object('id_user', id_user, 'full_name', full_name, 'role', role, 'n', n) ORDER BY n DESC) FROM (
        SELECT u.id_user, u.full_name, upper(u.user_role) role, count(*) n FROM public.desintermediation_alerts a
        JOIN public.users u ON u.id_user = a.user_id WHERE a.created_at >= v_from GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 8) t), '[]'::jsonb)
  ) INTO v;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION admin.desinter_list(p_admin_id uuid, p_status text DEFAULT NULL, p_severity text DEFAULT NULL,
  p_type text DEFAULT NULL, p_search text DEFAULT NULL, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v jsonb;
BEGIN
  PERFORM admin._perm_assert(p_admin_id, ARRAY['view_desintermediation']);
  p_limit := greatest(1, least(coalesce(p_limit, 50), 200)); p_offset := greatest(coalesce(p_offset, 0), 0);
  SELECT jsonb_build_object('total', coalesce(max(t.total), 0), 'items', coalesce(jsonb_agg(t.item ORDER BY t.ord), '[]'::jsonb)) INTO v
  FROM (
    SELECT count(*) OVER () AS total,
      row_number() OVER (ORDER BY (a.status = 'PENDING') DESC,
        CASE a.severity_level WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, a.created_at DESC) AS ord,
      jsonb_build_object(
        'id_alert', a.id_alert, 'status', a.status, 'severity', a.severity_level, 'type', a.trigger_type,
        'created_at', a.created_at, 'admin_notes', a.admin_notes, 'reviewed_at', a.reviewed_at,
        'excerpt', a.excerpt, 'details', a.details,
        'user', jsonb_build_object('id_user', u.id_user, 'full_name', u.full_name, 'role', upper(u.user_role), 'phone', u.phone_number),
        'counterparty', CASE WHEN c.id_user IS NULL THEN NULL ELSE jsonb_build_object('id_user', c.id_user, 'full_name', c.full_name, 'role', upper(c.user_role)) END,
        'message', CASE WHEN m.id_message IS NULL THEN NULL ELSE jsonb_build_object('id_message', m.id_message, 'content', m.content, 'sent_at', m.sent_at, 'conversation_id', m.conversation_id) END
      ) AS item
    FROM public.desintermediation_alerts a
    JOIN public.users u ON u.id_user = a.user_id
    LEFT JOIN public.users c ON c.id_user = a.counterparty_id
    LEFT JOIN public.chat_messages_logs m ON m.id_message = a.message_id
    WHERE (p_status IS NULL OR a.status = p_status)
      AND (p_severity IS NULL OR a.severity_level = p_severity)
      AND (p_type IS NULL OR a.trigger_type = p_type)
      AND (coalesce(p_search, '') = '' OR u.full_name ILIKE '%' || p_search || '%' OR c.full_name ILIKE '%' || p_search || '%' OR m.content ILIKE '%' || p_search || '%')
    ORDER BY ord LIMIT p_limit OFFSET p_offset
  ) t;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION admin.desinter_review(p_admin_id uuid, p_alert_id uuid, p_status text, p_notes text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v jsonb;
BEGIN
  PERFORM admin._perm_assert(p_admin_id, ARRAY['manage_desintermediation']);
  IF p_status NOT IN ('PENDING','CONFIRMED','DISMISSED') THEN RAISE EXCEPTION 'Statut invalide : %', p_status; END IF;
  UPDATE public.desintermediation_alerts
     SET status = p_status, admin_notes = coalesce(p_notes, admin_notes), reviewed_by = p_admin_id,
         reviewed_at = CASE WHEN p_status = 'PENDING' THEN NULL ELSE now() END
   WHERE id_alert = p_alert_id
  RETURNING jsonb_build_object('id_alert', id_alert, 'status', status, 'admin_notes', admin_notes, 'reviewed_at', reviewed_at) INTO v;
  IF v IS NULL THEN RAISE EXCEPTION 'Alerte introuvable'; END IF;
  RETURN v;
END $$;

REVOKE ALL ON FUNCTION admin.desinter_overview(uuid, integer), admin.desinter_list(uuid, text, text, text, text, integer, integer),
  admin.desinter_review(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin.desinter_overview(uuid, integer), admin.desinter_list(uuid, text, text, text, text, integer, integer),
  admin.desinter_review(uuid, uuid, text, text) TO authenticated, service_role;

-- 8) Durcissement (migration desinter_scan_search_path)
ALTER FUNCTION public.desinter_scan(text) SET search_path TO pg_catalog;
