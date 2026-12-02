-- 032 : relance les artisans sans photo de profil (notification push personnalisée, sans doublon sous 14 jours)
-- Utilisation : select * from docs.remind_artisans_photo(true);   -- aperçu, n'envoie rien
--               select * from docs.remind_artisans_photo(false);  -- envoi réel
-- « Sans photo » = aucun avatar, ou avatar par défaut (valeurs des réglages artisan_default_avatar_%, comme le fait le déclencheur de l'app).
BEGIN;

DROP FUNCTION IF EXISTS docs.remind_artisans_photo(boolean, text, int);

CREATE OR REPLACE FUNCTION docs.remind_artisans_photo(p_dry boolean DEFAULT true, p_limit int DEFAULT 500)
RETURNS TABLE (artisan text, avatar text, action text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','docs','pg_temp' AS $$
DECLARE r record; v_name text; v_title constant text := 'Ajoutez votre photo de profil';
BEGIN
  FOR r IN
    SELECT u.id_user, u.full_name, u.avatar_url
    FROM public.users u
    JOIN public.artisan_profiles ap ON ap.id_artisan = u.id_user
    WHERE upper(u.user_role) = 'ARTISAN' AND u.status = 'ACTIVE'
      AND (u.avatar_url IS NULL OR btrim(u.avatar_url) = ''
           OR EXISTS (SELECT 1 FROM public.app_settings s
                      WHERE s.setting_key LIKE 'artisan_default_avatar\_%' AND s.setting_value::text = u.avatar_url))
      AND NOT EXISTS (SELECT 1 FROM public.notifications n
                      WHERE n.user_id = u.id_user AND n.title = v_title AND n.created_at > now() - interval '14 days')
    ORDER BY u.created_at
    LIMIT p_limit
  LOOP
    v_name := initcap(btrim(r.full_name));
    artisan := r.full_name; avatar := COALESCE(r.avatar_url, '—');
    IF p_dry THEN action := 'à notifier';
    ELSE
      PERFORM public.notif_create(r.id_user, 'SYSTEM', v_title,
        'Bonjour ' || v_name || ', les clients choisissent en priorité les artisans qu''ils peuvent identifier. '
        || 'Ajoutez une photo de profil nette, de face et bien éclairée : elle inspire confiance et vous aide à recevoir davantage de missions.',
        NULL, jsonb_build_object('reason', 'AVATAR_MISSING'), 'SYSTEM'::notification_subtype);
      action := 'notifié';
    END IF;
    RETURN NEXT;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION docs.remind_artisans_photo(boolean, int) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
