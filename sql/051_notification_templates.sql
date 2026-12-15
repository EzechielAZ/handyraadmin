-- 051 · Modèles de messages de notification (titre + message modifiables depuis le dashboard)
-- Principe : un déclencheur BEFORE INSERT sur public.notifications remplace le titre/message d'origine par le modèle
-- (type de notification + audience), en insérant les variables lues dans `metadata`. Les fonctions existantes ne sont pas modifiées.
-- Sécurité : si le modèle est absent, inactif, ou si une variable manque, le texte d'origine est conservé. Aucune erreur ne bloque l'insertion.
-- SYSTEM (KYC…) et CHAT_NEW_MESSAGE (contenu des messages) ne sont jamais modélisés.

create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  subtype public.notification_subtype not null,
  audience text not null default 'ALL' check (audience in ('ALL','CLIENT','ARTISAN')),
  title text not null check (length(btrim(title)) between 2 and 80),
  body text not null check (length(btrim(body)) between 2 and 240),
  is_active boolean not null default true,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subtype, audience)
);
alter table public.notification_templates enable row level security;
revoke all on public.notification_templates from anon, authenticated;

create or replace function public.notif_render(p_tpl text, p_meta jsonb, p_o_title text, p_o_msg text)
returns text language plpgsql immutable set search_path = pg_catalog, public as $$
declare r text := p_tpl; m text[]; v text;
begin
  for m in select regexp_matches(p_tpl, '\{([a-z_]+)\}', 'g') loop
    v := case m[1]
      when 'titre_original' then p_o_title
      when 'message_original' then p_o_msg
      when 'montant' then case when p_meta->>'amount' is null then null
                          else regexp_replace(to_char(round((p_meta->>'amount')::numeric), 'FM999999999990'), '(\d)(?=(\d{3})+$)', '\1 ', 'g') || ' F' end
      else p_meta->>m[1] end;
    if v is null or v = '' then return null; end if;
    r := replace(r, '{' || m[1] || '}', v);
  end loop;
  return r;
end $$;

create or replace function public.trg_notif_apply_template()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
declare t public.notification_templates; v_aud text; tt text; bb text;
begin
  if NEW.subtype is null or NEW.subtype in ('SYSTEM','CHAT_NEW_MESSAGE') then return NEW; end if;
  select upper(user_role::text) into v_aud from public.users where id_user = NEW.user_id;
  select * into t from public.notification_templates
    where subtype = NEW.subtype and is_active and audience in (coalesce(v_aud,'ALL'), 'ALL')
    order by (audience = 'ALL') limit 1;
  if t.id is null then return NEW; end if;
  tt := public.notif_render(t.title, NEW.metadata, NEW.title, NEW.message);
  bb := public.notif_render(t.body,  NEW.metadata, NEW.title, NEW.message);
  if tt is not null and bb is not null then NEW.title := tt; NEW.message := bb; end if;
  return NEW;
exception when others then
  return NEW;
end $$;

drop trigger if exists trg_notif_apply_template on public.notifications;
create trigger trg_notif_apply_template before insert on public.notifications
  for each row execute function public.trg_notif_apply_template();
revoke all on function public.notif_render(text,jsonb,text,text), public.trg_notif_apply_template() from public, anon, authenticated;

-- Variables autorisées pour un type : clés récentes de metadata (hors identifiants/URL) + montant/titre_original/message_original
create or replace function admin._notif_vars(p_subtype public.notification_subtype)
returns text[] language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(array_agg(distinct k), '{}') || array['titre_original','message_original'] from (
    select kv.key k from (select metadata from public.notifications where subtype = p_subtype and metadata is not null order by created_at desc limit 60) m,
      lateral jsonb_each_text(m.metadata) kv where kv.key !~ '(_id$|_url$|^id$)'
    union select 'montant' where exists (select 1 from public.notifications where subtype = p_subtype and metadata ? 'amount')) z
$$;

create or replace function admin.notif_templates(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare r jsonb;
begin
  perform admin._notif_assert(p_admin_id);
  select coalesce(jsonb_agg(jsonb_build_object(
    'subtype', e::text, 'locked', e in ('SYSTEM','CHAT_NEW_MESSAGE'),
    'used90', (select count(*) from public.notifications n where n.subtype = e and n.created_at >= now() - interval '90 days'),
    'variables', (select coalesce(jsonb_agg(jsonb_build_object('key', z.k, 'example', z.ex) order by z.k), '[]') from (
        select distinct on (kv.key) kv.key k, left(kv.value, 40) ex
        from (select metadata from public.notifications where subtype = e and metadata is not null order by created_at desc limit 60) m,
             lateral jsonb_each_text(m.metadata) kv
        where kv.key !~ '(_id$|_url$|^id$)' and kv.value is not null and kv.value <> '' order by kv.key) z),
    'original', (select jsonb_build_object('title', n.title, 'body', n.message, 'meta', n.metadata) from public.notifications n where n.subtype = e order by n.created_at desc limit 1),
    'templates', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'audience', t.audience, 'title', t.title, 'body', t.body, 'active', t.is_active, 'updatedAt', t.updated_at) order by t.audience), '[]')
                  from public.notification_templates t where t.subtype = e)
  ) order by e::text), '[]') into r
  from unnest(enum_range(null::public.notification_subtype)) e;
  return r;
end $$;

create or replace function admin.notif_template_upsert(p_admin_id uuid, p_subtype text, p_audience text, p_title text, p_body text, p_active boolean default true)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
declare v_sub public.notification_subtype := p_subtype::public.notification_subtype; v_allowed text[]; x text[]; v_id uuid;
begin
  perform admin._notif_assert(p_admin_id, true);
  if v_sub in ('SYSTEM','CHAT_NEW_MESSAGE') then raise exception 'Ce type ne peut pas être personnalisé' using errcode = '22023'; end if;
  if p_audience not in ('ALL','CLIENT','ARTISAN') then raise exception 'Audience invalide' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_title,''))) not between 2 and 80 then raise exception 'Titre : 2 à 80 caractères' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_body,''))) not between 2 and 240 then raise exception 'Message : 2 à 240 caractères' using errcode = '22023'; end if;
  v_allowed := admin._notif_vars(v_sub);
  for x in select regexp_matches(p_title || ' ' || p_body, '\{([^}]*)\}', 'g') loop
    if not (x[1] = any (v_allowed)) then raise exception 'Variable inconnue : {%}', x[1] using errcode = '22023'; end if;
  end loop;
  insert into public.notification_templates(subtype, audience, title, body, is_active, updated_by)
  values (v_sub, p_audience, btrim(p_title), btrim(p_body), coalesce(p_active, true), p_admin_id)
  on conflict (subtype, audience) do update set title = excluded.title, body = excluded.body, is_active = excluded.is_active, updated_by = excluded.updated_by, updated_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function admin.notif_template_delete(p_admin_id uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $$
begin
  perform admin._notif_assert(p_admin_id, true);
  delete from public.notification_templates where id = p_id;
  return jsonb_build_object('id', p_id);
end $$;

revoke all on function admin._notif_vars(public.notification_subtype) from public, anon, authenticated;
revoke all on function admin.notif_templates(uuid), admin.notif_template_upsert(uuid,text,text,text,text,boolean), admin.notif_template_delete(uuid,uuid) from public, anon;
grant execute on function admin.notif_templates(uuid), admin.notif_template_upsert(uuid,text,text,text,text,boolean), admin.notif_template_delete(uuid,uuid) to authenticated;
