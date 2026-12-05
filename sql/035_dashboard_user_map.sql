-- 035 : carte de répartition des utilisateurs (dashboard). Points agrégés à ~1 km : aucune position exacte exposée.
CREATE OR REPLACE FUNCTION admin.dashboard_user_map(p_admin_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path TO 'public','admin','pg_temp' AS $$
BEGIN
  PERFORM admin.docs_assert_admin(p_admin_id);
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('lat', g.lat, 'lng', g.lng, 'clients', g.clients, 'artisans', g.artisans, 'total', g.clients + g.artisans)
                     ORDER BY g.clients + g.artisans DESC)
    FROM (
      SELECT round(p.lat::numeric, 2) AS lat, round(p.lng::numeric, 2) AS lng,
             count(*) FILTER (WHERE p.role = 'client')::int  AS clients,
             count(*) FILTER (WHERE p.role = 'artisan')::int AS artisans
      FROM (
        SELECT DISTINCT ON (u.id_user) u.id_user, lower(u.user_role::text) AS role,
               l.latitude::float8 AS lat, l.longitude::float8 AS lng
        FROM public.users u
        JOIN public.user_locations l ON to_jsonb(l)->>'user_id' = u.id_user::text
        WHERE l.latitude IS NOT NULL AND l.longitude IS NOT NULL
          AND l.latitude BETWEEN -90 AND 90 AND l.longitude BETWEEN -180 AND 180
          AND lower(u.user_role::text) IN ('client','artisan')
        ORDER BY u.id_user, to_jsonb(l)->>'updated_at' DESC NULLS LAST, to_jsonb(l)->>'created_at' DESC NULLS LAST
      ) p
      GROUP BY 1, 2
    ) g
  ), '[]'::jsonb);
END $$;
GRANT EXECUTE ON FUNCTION admin.dashboard_user_map(uuid) TO authenticated, service_role;
NOTIFY pgrst, 'reload schema';
