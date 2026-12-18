-- 056 : désintermédiation — détection étendue aux missions, devis, lignes de devis, bios artisans et avis.
-- Même moteur (public.desinter_scan), mêmes sévérités et notifications que les messages du chat.
-- Colonnes : source_type / source_id / snapshot (texte analysé). Le comportement (échanges sans mission) a source_type = BEHAVIOUR.
-- Appliqué via la migration Supabase "desintermediation_sources".

ALTER TABLE public.desintermediation_alerts
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'CHAT_MESSAGE',
  ADD COLUMN IF NOT EXISTS source_id uuid,
  ADD COLUMN IF NOT EXISTS snapshot text;

ALTER TABLE public.desintermediation_alerts DROP CONSTRAINT IF EXISTS desinter_source_type_check;
ALTER TABLE public.desintermediation_alerts ADD CONSTRAINT desinter_source_type_check
  CHECK (source_type IN ('CHAT_MESSAGE','MISSION','QUOTE','QUOTE_LINE','PROFILE_BIO','REVIEW','BEHAVIOUR'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_desinter_source ON public.desintermediation_alerts (source_type, source_id, trigger_type) WHERE source_id IS NOT NULL;

UPDATE public.desintermediation_alerts SET source_type = 'BEHAVIOUR' WHERE trigger_type = 'NO_MISSION_AFTER_CONTACT';

CREATE OR REPLACE FUNCTION public.trg_desinter_source_type() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.trigger_type = 'NO_MISSION_AFTER_CONTACT' THEN NEW.source_type := 'BEHAVIOUR'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_desinter_source_type ON public.desintermediation_alerts;
CREATE TRIGGER trg_desinter_source_type BEFORE INSERT ON public.desintermediation_alerts
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_source_type();

-- Arguments : source_type, colonne id, colonne auteur, colonne interlocuteur ('none' si sans objet), colonnes de texte...
CREATE OR REPLACE FUNCTION public.trg_desinter_text() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE j jsonb := to_jsonb(NEW); jo jsonb; st text := TG_ARGV[0]; sid uuid; author uuid; cp uuid; txt text := ''; otxt text := ''; i int; r record; n int;
BEGIN
  IF NOT COALESCE((public.desinter_cfg()->>'enabled')::boolean, true) THEN RETURN NEW; END IF;
  FOR i IN 4 .. TG_NARGS - 1 LOOP txt := txt || E'\n' || COALESCE(j->>TG_ARGV[i], ''); END LOOP;
  IF btrim(txt) = '' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    jo := to_jsonb(OLD);
    FOR i IN 4 .. TG_NARGS - 1 LOOP otxt := otxt || E'\n' || COALESCE(jo->>TG_ARGV[i], ''); END LOOP;
    IF otxt = txt THEN RETURN NEW; END IF;
  END IF;

  sid := (j->>TG_ARGV[1])::uuid;
  IF st = 'QUOTE' THEN
    author := (j->>'artisan_id')::uuid;
    SELECT mi.client_id INTO cp FROM public.missions mi WHERE mi.id_mission = (j->>'mission_id')::uuid;
  ELSIF st = 'QUOTE_LINE' THEN
    SELECT q.artisan_id, mi.client_id INTO author, cp FROM public.quotes q
      LEFT JOIN public.missions mi ON mi.id_mission = q.mission_id WHERE q.id_quote = (j->>'quote_id')::uuid;
  ELSE
    author := (j->>TG_ARGV[2])::uuid;
    IF TG_ARGV[3] <> 'none' THEN cp := (j->>TG_ARGV[3])::uuid; END IF;
  END IF;
  IF author IS NULL THEN RETURN NEW; END IF;

  FOR r IN
    SELECT s.trigger_type AS ty,
           (array_agg(s.severity ORDER BY CASE s.severity WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END))[1] AS sev,
           (array_agg(s.excerpt ORDER BY CASE s.severity WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END))[1] AS ex,
           array_agg(s.rule) AS rules
    FROM public.desinter_scan(txt) s GROUP BY s.trigger_type
  LOOP
    INSERT INTO public.desintermediation_alerts
      (message_id, user_id, counterparty_id, trigger_type, severity_level, excerpt, details, source_type, source_id, snapshot)
    VALUES (NULL, author, cp, r.ty, r.sev, r.ex, jsonb_build_object('rules', r.rules, 'source', lower(TG_OP)), st, sid, left(btrim(txt), 2000))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 1 AND r.sev IN ('HIGH', 'MEDIUM') THEN
      PERFORM docs._activity('desinter_' || lower(r.sev), author,
        'Désintermédiation possible (' || r.ty || ') dans ' || CASE st WHEN 'MISSION' THEN 'une mission' WHEN 'QUOTE' THEN 'un devis'
          WHEN 'QUOTE_LINE' THEN 'une ligne de devis' WHEN 'PROFILE_BIO' THEN 'une bio artisan' ELSE 'un avis' END,
        jsonb_build_object('Type', r.ty, 'Sévérité', r.sev, 'Source', st, 'Règles', array_to_string(r.rules, ', ')),
        '/desintermediation');
    END IF;
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  BEGIN
    INSERT INTO public.trigger_error_logs (trigger_name, error_message) VALUES ('trg_desinter_text:' || COALESCE(st, '?'), SQLERRM);
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.trg_desinter_text(), public.trg_desinter_source_type() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_desinter_mission ON public.missions;
CREATE TRIGGER trg_desinter_mission AFTER INSERT OR UPDATE OF title, description ON public.missions
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_text('MISSION', 'id_mission', 'client_id', 'artisan_id', 'title', 'description');
DROP TRIGGER IF EXISTS trg_desinter_quote ON public.quotes;
CREATE TRIGGER trg_desinter_quote AFTER INSERT OR UPDATE OF notes ON public.quotes
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_text('QUOTE', 'id_quote', 'artisan_id', 'none', 'notes');
DROP TRIGGER IF EXISTS trg_desinter_quote_line ON public.quote_lines;
CREATE TRIGGER trg_desinter_quote_line AFTER INSERT OR UPDATE OF description, notes ON public.quote_lines
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_text('QUOTE_LINE', 'id_line', 'none', 'none', 'description', 'notes');
DROP TRIGGER IF EXISTS trg_desinter_bio ON public.artisan_profiles;
CREATE TRIGGER trg_desinter_bio AFTER INSERT OR UPDATE OF bio ON public.artisan_profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_text('PROFILE_BIO', 'id_artisan', 'id_artisan', 'none', 'bio');
DROP TRIGGER IF EXISTS trg_desinter_review ON public.reviews;
CREATE TRIGGER trg_desinter_review AFTER INSERT OR UPDATE OF comment ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.trg_desinter_text('REVIEW', 'id_review', 'client_id', 'artisan_id', 'comment');

-- RPC : expose source_type / source_id / snapshot, recherche aussi dans le texte analysé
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
        'source_type', a.source_type, 'source_id', a.source_id, 'snapshot', a.snapshot,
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
      AND (coalesce(p_search, '') = '' OR u.full_name ILIKE '%' || p_search || '%' OR c.full_name ILIKE '%' || p_search || '%'
           OR m.content ILIKE '%' || p_search || '%' OR a.snapshot ILIKE '%' || p_search || '%')
    ORDER BY ord LIMIT p_limit OFFSET p_offset
  ) t;
  RETURN v;
END $$;
