-- 041 — Mesure d'audience anonyme (sans cookie, sans IP, sans identifiant persistant)
-- Site (landing) + dashboard : vues de pages ; clics (site uniquement). Rétention 180 jours.
create table if not exists admin.web_events (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  site      text not null check (site in ('landing','admin')),
  kind      text not null check (kind in ('view','click')),
  path      text not null,
  label     text,
  referrer  text,
  device    text,
  lang      text,
  session   text
);
create index if not exists web_events_at_idx      on admin.web_events (at desc);
create index if not exists web_events_site_at_idx on admin.web_events (site, at desc);
create index if not exists web_events_session_idx on admin.web_events (session, at desc);
alter table admin.web_events enable row level security;  -- aucune policy : accès uniquement via les fonctions ci-dessous

-- Collecte (appelable par les visiteurs). Nettoie et borne chaque champ ; limite le débit par session.
create or replace function public.track_event(
  p_site text, p_kind text, p_path text, p_label text default null, p_referrer text default null,
  p_device text default null, p_lang text default null, p_session text default null)
returns void language plpgsql security definer set search_path = public, admin, pg_temp as $$
declare v_path text; v_ref text; v_sess text := left(coalesce(p_session,''), 40);
begin
  if p_site not in ('landing','admin') or p_kind not in ('view','click') then return; end if;
  v_path := left(regexp_replace(split_part(split_part(coalesce(p_path,'/'),'?',1),'#',1),
            '/([0-9a-fA-F]{8}-[0-9a-fA-F-]{27}|[0-9]{3,})(?=/|$)', '/:id', 'g'), 120);
  v_ref := nullif(left(lower(regexp_replace(coalesce(p_referrer,''), '^https?://([^/?#]+).*$', '\1')), 80), '');
  if v_sess <> '' and (select count(*) from admin.web_events where session = v_sess and at > now() - interval '1 minute') >= 60 then return; end if;
  insert into admin.web_events (site, kind, path, label, referrer, device, lang, session)
  values (p_site, p_kind, v_path, nullif(left(trim(p_label),80),''), v_ref,
          case when p_device in ('mobile','tablet','desktop') then p_device end,
          nullif(left(p_lang,5),''), nullif(v_sess,''));
end $$;
revoke all on function public.track_event(text,text,text,text,text,text,text,text) from public;
grant execute on function public.track_event(text,text,text,text,text,text,text,text) to anon, authenticated;

-- Lecture (admin) : tout en un JSON
create or replace function admin.web_analytics(p_admin_id uuid, p_days int default 30, p_site text default null)
returns jsonb language plpgsql stable security definer set search_path = public, admin, pg_temp as $$
declare v_since timestamptz := date_trunc('day', now()) - ((greatest(least(coalesce(p_days,30),365),1) - 1) || ' days')::interval;
begin
  perform admin._reports_assert(p_admin_id, false);
  return (
    with e as (select * from admin.web_events where at >= v_since and (p_site is null or site = p_site))
    select jsonb_build_object(
      'since', v_since,
      'views',    (select count(*) from e where kind='view'),
      'sessions', (select count(distinct session) from e where kind='view'),
      'clicks',   (select count(*) from e where kind='click'),
      'daily', coalesce((select jsonb_agg(jsonb_build_object('day', g::date, 'views', coalesce(v.n,0), 'sessions', coalesce(v.s,0)) order by g)
                         from generate_series(v_since, date_trunc('day', now()), '1 day') g
                         left join (select date_trunc('day', at) as dd, count(*) as n, count(distinct session) as s from e where kind='view' group by 1) v on v.dd = g), '[]'),
      'pages',   coalesce((select jsonb_agg(x) from (select site, path, count(*) views, count(distinct session) sessions from e where kind='view' group by 1,2 order by 3 desc limit 12) x), '[]'),
      'clicked', coalesce((select jsonb_agg(x) from (select label, path, count(*) clicks from e where kind='click' and label is not null group by 1,2 order by 3 desc limit 12) x), '[]'),
      'referrers', coalesce((select jsonb_agg(x) from (select referrer, count(distinct session) sessions from e where kind='view' and referrer is not null group by 1 order by 2 desc limit 8) x), '[]'),
      'devices', coalesce((select jsonb_agg(x) from (select device, count(distinct session) sessions from e where kind='view' and device is not null group by 1 order by 2 desc) x), '[]')
    ));
end $$;
revoke all on function admin.web_analytics(uuid,int,text) from public;
grant execute on function admin.web_analytics(uuid,int,text) to authenticated;

-- Rétention : purge hebdomadaire (dimanche 03:00 UTC)
select cron.unschedule('web-events-purge') where exists (select 1 from cron.job where jobname='web-events-purge');
select cron.schedule('web-events-purge', '0 3 * * 0', $$delete from admin.web_events where at < now() - interval '180 days'$$);

-- v2 (comparaison période précédente, rebond, pages/visite, langues) : voir migration web_analytics_v2 (fonction admin.web_analytics remplacée)
