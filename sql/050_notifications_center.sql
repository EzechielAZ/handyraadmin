-- 050 · Centre de notifications (page « Notifications » du dashboard)
-- Permissions : view_notifications (statistiques agrégées, sans donnée personnelle), manage_notifications (images illustratives)
-- Micro-fonctions : une par bloc d'écran, appelées à la demande (chargement différé côté dashboard).

insert into admin.permissions(code, grp, label, enforced, locked, sort) values
  ('view_notifications',   'Communication', 'Voir les statistiques de notifications', true, false, 90),
  ('manage_notifications', 'Communication', 'Gérer les images des notifications',     true, false, 91)
on conflict (code) do update set grp = excluded.grp, label = excluded.label, enforced = true;

insert into admin.role_permissions(role_name, permission)
select r, p from (values ('ADMIN','view_notifications'),('ADMIN','manage_notifications'),
                         ('MARKETING','view_notifications'),('MARKETING','manage_notifications'),
                         ('MODERATOR','view_notifications'),('OPERATIONS','view_notifications')) v(r, p)
on conflict do nothing;

create or replace function admin._notif_assert(p_admin_id uuid, p_write boolean default false)
returns void language plpgsql security definer set search_path = pg_catalog, public, admin as $$
begin
  perform admin._perm_assert(p_admin_id, case when p_write then array['manage_notifications']
                                              else array['view_notifications','manage_notifications'] end);
end $$;

-- Appelée par l'edge function admin-upload-url (dossier « notifications »)
create or replace function admin.notif_assert_write(p_admin_id uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, admin as $$
begin perform admin._notif_assert(p_admin_id, true); return true; end $$;

-- 1. Indicateurs clés (période + période précédente)
create or replace function admin.notif_kpis(p_admin_id uuid, p_days int default 30)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare d int := least(greatest(coalesce(p_days,30),1),365); cur record; prv record; v_users int; v_tokens int; v_err int;
begin
  perform admin._notif_assert(p_admin_id);
  select count(*) sent, count(*) filter (where n.is_seen) seen, count(*) filter (where n.is_opened) opened,
         count(*) filter (where exists (select 1 from public.notification_images i where i.subtype = n.subtype and i.is_active and i.url is not null)) with_image
    into cur from public.notifications n where n.created_at >= now() - make_interval(days => d);
  select count(*) sent, count(*) filter (where n.is_seen) seen, count(*) filter (where n.is_opened) opened
    into prv from public.notifications n
    where n.created_at >= now() - make_interval(days => 2*d) and n.created_at < now() - make_interval(days => d);
  select count(*), count(*) filter (where expo_push_token like 'ExponentPushToken%') into v_users, v_tokens from public.users where deleted_at is null;
  select count(*) into v_err from public.trigger_error_logs where trigger_name = 'handle_new_notification' and created_at >= now() - interval '7 days';
  return jsonb_build_object('days', d, 'sent', cur.sent, 'seen', cur.seen, 'opened', cur.opened, 'withImage', cur.with_image,
    'prevSent', prv.sent, 'prevSeen', prv.seen, 'prevOpened', prv.opened,
    'users', v_users, 'pushUsers', v_tokens, 'errors7d', v_err);
end $$;

-- 2. Série quotidienne (fuseau Bénin)
create or replace function admin.notif_series(p_admin_id uuid, p_days int default 30)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare d int := least(greatest(coalesce(p_days,30),1),365); r jsonb;
begin
  perform admin._notif_assert(p_admin_id);
  select coalesce(jsonb_agg(jsonb_build_object('d', g.day, 'sent', coalesce(x.sent,0), 'seen', coalesce(x.seen,0), 'opened', coalesce(x.opened,0)) order by g.day), '[]')
    into r
  from (select generate_series(((now() at time zone 'Africa/Porto-Novo')::date - (d-1)), (now() at time zone 'Africa/Porto-Novo')::date, interval '1 day')::date as day) g
  left join (select ((created_at at time zone 'UTC') at time zone 'Africa/Porto-Novo')::date as day, count(*) sent,
                    count(*) filter (where is_seen) seen, count(*) filter (where is_opened) opened
             from public.notifications where created_at >= now() - make_interval(days => d + 1) group by 1) x on x.day = g.day;
  return r;
end $$;

-- 3. Performance par type de notification
create or replace function admin.notif_by_subtype(p_admin_id uuid, p_days int default 30)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare d int := least(greatest(coalesce(p_days,30),1),365); r jsonb;
begin
  perform admin._notif_assert(p_admin_id);
  select coalesce(jsonb_agg(row_to_json(q)::jsonb order by q.sent desc), '[]') into r from (
    select coalesce(n.subtype::text, '—') subtype, count(*) sent, count(*) filter (where n.is_seen) seen, count(*) filter (where n.is_opened) opened,
      (select jsonb_build_object('id', i.id, 'url', i.url, 'label', i.label, 'active', i.is_active)
         from public.notification_images i where i.subtype = n.subtype limit 1) image
    from public.notifications n where n.created_at >= now() - make_interval(days => d) group by n.subtype) q;
  return r;
end $$;

-- 4. Appareils et couverture push (agrégé)
create or replace function admin.notif_devices(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare r jsonb;
begin
  perform admin._notif_assert(p_admin_id);
  select jsonb_build_object(
    'platforms', (select coalesce(jsonb_agg(jsonb_build_object('platform', coalesce(platform,'inconnu'), 'n', n) order by n desc), '[]')
                  from (select platform, count(*) n from public.device_push_tokens where is_active group by 1) p),
    'activeTokens', (select count(*) from public.device_push_tokens where is_active),
    'staleTokens',  (select count(*) from public.device_push_tokens where is_active and updated_at < now() - interval '60 days'),
    'byRole', (select coalesce(jsonb_agg(jsonb_build_object('role', role, 'total', total, 'withToken', with_token) order by total desc), '[]')
               from (select upper(user_role::text) role, count(*) total, count(*) filter (where expo_push_token like 'ExponentPushToken%') with_token
                     from public.users where deleted_at is null group by 1) x)
  ) into r;
  return r;
end $$;

-- 5. Images illustratives + types disponibles
create or replace function admin.notif_images(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare r jsonb;
begin
  perform admin._notif_assert(p_admin_id);
  select jsonb_build_object(
    'images', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'label', i.label, 'url', i.url, 'alt', i.alt_text, 'tone', i.tone,
                'subtype', i.subtype::text, 'active', i.is_active, 'sort', i.sort_order, 'updatedAt', i.updated_at) order by i.sort_order, i.code), '[]')
               from public.notification_images i),
    'subtypes', (select coalesce(jsonb_agg(jsonb_build_object('subtype', e::text,
                  'used90', (select count(*) from public.notifications n where n.subtype = e and n.created_at >= now() - interval '90 days'),
                  'imageId', (select i.id from public.notification_images i where i.subtype = e limit 1),
                  'hasActive', exists (select 1 from public.notification_images i where i.subtype = e and i.is_active)) order by e::text), '[]')
                 from unnest(enum_range(null::notification_subtype)) e)
  ) into r;
  return r;
end $$;

-- 6. Créer / modifier une image (un type de notification = une seule image)
create or replace function admin.notif_image_upsert(p_admin_id uuid, p_id uuid, p_code text, p_label text, p_url text, p_alt text,
                                                    p_tone text, p_subtype text, p_active boolean default true, p_sort int default null)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare v_sub public.notification_subtype := nullif(btrim(coalesce(p_subtype,'')), '')::public.notification_subtype;
        v_file text := regexp_replace(coalesce(p_url,''), '^.*/', ''); v_row public.notification_images; v_other text;
begin
  perform admin._notif_assert(p_admin_id, true);
  if p_url is null or p_url !~ '^https://' then raise exception 'Image requise (URL https)' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_label,''))) not between 2 and 80 then raise exception 'Libellé : 2 à 80 caractères' using errcode = '22023'; end if;
  if p_tone not in ('SUCCESS','ERROR','WARNING','INFO','ACTION') then raise exception 'Tonalité invalide' using errcode = '22023'; end if;
  if v_sub is not null then
    select i.label into v_other from public.notification_images i where i.subtype = v_sub and i.id is distinct from p_id limit 1;
    if v_other is not null then raise exception 'Ce type est déjà illustré par « % ». Modifiez cette image au lieu d''en créer une autre.', v_other using errcode = '23505'; end if;
  end if;
  if p_id is null then
    if p_code !~ '^[A-Z][A-Z0-9_]{2,39}$' then raise exception 'Code : majuscules, chiffres et _ (3 à 40 caractères)' using errcode = '22023'; end if;
    insert into public.notification_images(code, label, file_name, url, alt_text, tone, subtype, is_active, sort_order)
    values (p_code, btrim(p_label), v_file, p_url, nullif(btrim(coalesce(p_alt,'')),''), p_tone, v_sub, coalesce(p_active,true),
            coalesce(p_sort, (select coalesce(max(sort_order),0)+1 from public.notification_images)))
    returning * into v_row;
  else
    update public.notification_images set label = btrim(p_label), url = p_url, alt_text = nullif(btrim(coalesce(p_alt,'')),''), tone = p_tone,
        subtype = v_sub, is_active = coalesce(p_active, is_active), sort_order = coalesce(p_sort, sort_order), updated_at = now(),
        file_name = case when url is distinct from p_url then v_file else file_name end
      where id = p_id returning * into v_row;
    if v_row.id is null then raise exception 'Image introuvable' using errcode = 'P0002'; end if;
  end if;
  return jsonb_build_object('id', v_row.id, 'code', v_row.code);
end $$;

-- 7. Activer / désactiver (micro-requête)
create or replace function admin.notif_image_set_active(p_admin_id uuid, p_id uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
begin
  perform admin._notif_assert(p_admin_id, true);
  update public.notification_images set is_active = p_active, updated_at = now() where id = p_id;
  if not found then raise exception 'Image introuvable' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', p_id, 'active', p_active);
end $$;

revoke all on function admin._notif_assert(uuid,boolean) from public, anon, authenticated;
revoke all on function admin.notif_assert_write(uuid), admin.notif_kpis(uuid,int), admin.notif_series(uuid,int), admin.notif_by_subtype(uuid,int),
  admin.notif_devices(uuid), admin.notif_images(uuid), admin.notif_image_upsert(uuid,uuid,text,text,text,text,text,text,boolean,int),
  admin.notif_image_set_active(uuid,uuid,boolean) from public, anon;
grant execute on function admin.notif_assert_write(uuid), admin.notif_kpis(uuid,int), admin.notif_series(uuid,int), admin.notif_by_subtype(uuid,int),
  admin.notif_devices(uuid), admin.notif_images(uuid), admin.notif_image_upsert(uuid,uuid,text,text,text,text,text,text,boolean,int),
  admin.notif_image_set_active(uuid,uuid,boolean) to authenticated;

-- Edge function admin-upload-url : dossier « notifications » ajouté, contrôlé par admin.notif_assert_write (manage_notifications).

-- Correctif : le menu lit les droits dans la matrice, SUPER_ADMIN y est inscrit explicitement.
insert into admin.role_permissions(role_name, permission) values ('SUPER_ADMIN','view_notifications'),('SUPER_ADMIN','manage_notifications') on conflict do nothing;
