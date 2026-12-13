-- Test de non-régression des accès (RBAC) — à lancer après chaque migration touchant aux gardes.
-- Compare, pour chaque rôle, l'accès réel de quelques gardes clés à la configuration PAR DÉFAUT (livrée par 046).
-- Si le Super admin a modifié la matrice, des écarts sont normaux : relire alors la liste.
-- Les rôles sans membre actif sont ignorés (listés dans le résultat).
-- Résultat : exception 'RBAC OK ...' (tout est conforme) ou 'RBAC ÉCARTS : ...'.
select set_config('request.jwt.claims','{"role":"service_role"}',true);
do $$
declare
  roles text[] := array['SUPER_ADMIN','ADMIN','MODERATOR','OPERATIONS','FINANCE'];
  r text; uid uuid; tgt uuid; got boolean; n int := 0; bad text := ''; skipped text := ''; g record; d text; a text;
begin
  select id_user into tgt from public.users where user_role = 'CLIENT' limit 1;
  for g in select * from (values
    ('artisans_list',      'SUPER_ADMIN,ADMIN,MODERATOR'),
    ('detail_money',       'SUPER_ADMIN,ADMIN,FINANCE'),
    ('detail_messages',    'SUPER_ADMIN,ADMIN,MODERATOR'),
    ('detail_core',        'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS,FINANCE'),
    ('detail_activity',    'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS'),
    ('dashboard_overview', 'SUPER_ADMIN,ADMIN,MODERATOR'),
    ('missions_list',      'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS'),
    ('reports_list',       'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS'),
    ('payments_stats',     'SUPER_ADMIN,ADMIN,FINANCE'),
    ('docs_features_write','SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS'),
    ('docs_adrs_write',    'SUPER_ADMIN,ADMIN'),
    ('docs_adrs_read',     'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS,FINANCE'),
    ('docs_tests_write',   'SUPER_ADMIN,ADMIN,MODERATOR,OPERATIONS')
  ) v(k, allowed) loop
    foreach r in array roles loop
      select au.user_id into uid from admin.users au join admin.roles x on x.id_role = au.role_id where x.role_name = r and au.is_active limit 1;
      if uid is null then if position(r in skipped) = 0 then skipped := skipped || r || ' '; end if; continue; end if;
      begin
        case g.k
          when 'artisans_list'       then perform admin.artisans_list(uid,null,null,null,null,null,'created_at','desc',1,5);
          when 'detail_money'        then perform admin.user_detail_section(uid,tgt,'money');
          when 'detail_messages'     then perform admin.user_detail_section(uid,tgt,'messages');
          when 'detail_core'         then perform admin.user_detail_section(uid,tgt,'core');
          when 'detail_activity'     then perform admin.user_detail_section(uid,tgt,'activity');
          when 'dashboard_overview'  then perform admin.dashboard_overview(uid);
          when 'missions_list'       then perform admin.missions_list(uid,null,null,null,null,null,null,null,'created_at','desc',1,5,null,null);
          when 'reports_list'        then perform admin.reports_list(uid,null,null,null,null,null,'created_at','desc',1,5);
          when 'payments_stats'      then perform admin.payments_stats(uid,null,null);
          when 'docs_features_write' then perform admin.docs_assert_admin(uid,'features','write');
          when 'docs_adrs_write'     then perform admin.docs_assert_admin(uid,'adrs','write');
          when 'docs_adrs_read'      then perform admin.docs_assert_admin(uid,'adrs','read');
          when 'docs_tests_write'    then perform admin.docs_assert_admin(uid,'tests','write');
        end case;
        got := true;
      exception when others then
        got := not (sqlstate = '42501');   -- seul un refus d'accès compte comme « non »
      end;
      n := n + 1;
      if got <> (r = any (string_to_array(g.allowed, ','))) then bad := bad || g.k || '/' || r || '(' || got || ') '; end if;
    end loop;
  end loop;
  raise exception '%', case when bad = '' then 'RBAC OK : ' || n || ' vérifications conformes' || case when skipped <> '' then ' (rôles sans membre actif, non testés : ' || skipped || ')' else '' end else 'RBAC ÉCARTS : ' || bad end;
end $$;
