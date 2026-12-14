-- 048 · Audit de sécurité et de cohérence de la base (page « Sécurité » du dashboard)
-- Tables : admin.security_scans (historique), admin.security_exceptions (risques acceptés, justifiés)
-- Fonctions : admin._security_findings (les contrôles), admin._security_scan_store (exécute + enregistre),
--             admin.security_scan_run / security_overview / security_exception_set (RPC, permission manage_security)
-- Planification : pg_cron quotidien (06:00 UTC) via _security_scan_store('CRON')

create table if not exists admin.security_scans (
  id bigserial primary key,
  run_at timestamptz not null default now(),
  run_by uuid,
  trigger text not null default 'MANUAL' check (trigger in ('MANUAL','CRON')),
  score int not null,
  counts jsonb not null,
  findings jsonb not null
);
create index if not exists security_scans_run_at_idx on admin.security_scans (run_at desc);
alter table admin.security_scans enable row level security;

create table if not exists admin.security_exceptions (
  fingerprint text primary key,           -- « contrôle|objet »
  reason text not null check (length(btrim(reason)) >= 10),
  accepted_by uuid,
  accepted_at timestamptz not null default now()
);
alter table admin.security_exceptions enable row level security;
revoke all on admin.security_scans, admin.security_exceptions from anon, authenticated;

-- Constat : {id, severity, category, title, detail, fix, items:[{name, note}]}
create or replace function admin._finding(p_id text, p_sev text, p_cat text, p_title text, p_detail text, p_fix text, p_items jsonb)
returns jsonb language sql immutable as $$
  select case when jsonb_array_length(coalesce(p_items,'[]'::jsonb)) = 0 then null else
    jsonb_build_object('id',p_id,'severity',p_sev,'category',p_cat,'title',p_title,'detail',p_detail,'fix',p_fix,'items',p_items) end
$$;

create or replace function admin._security_findings()
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin, auth, storage, cron as $fn$
declare r jsonb := '[]'::jsonb; f jsonb; items jsonb;
begin
  -- 1. Tables sans RLS accessibles aux comptes de l'app (hors tables d'extension)
  select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'note',
      case when has_table_privilege('anon',c.oid,'INSERT') or has_table_privilege('anon',c.oid,'UPDATE') or has_table_privilege('anon',c.oid,'DELETE') then 'écriture sans connexion'
           when has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'DELETE') then 'écriture par tout compte connecté'
           else 'lecture ouverte' end) order by c.relname),'[]')
    into items
  from pg_class c
  where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and not c.relrowsecurity
    and not exists (select 1 from pg_depend d where d.objid=c.oid and d.deptype='e')
    and (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT')
      or has_table_privilege('authenticated',c.oid,'INSERT') or has_table_privilege('authenticated',c.oid,'UPDATE') or has_table_privilege('authenticated',c.oid,'DELETE'));
  f := admin._finding('rls_off','critical','Accès aux données','Tables sans RLS accessibles depuis l''application',
    'Ces tables n''ont aucune règle de ligne : tout compte connecté (voire anonyme) peut les lire ou les modifier via l''API.',
    'Activer RLS (ALTER TABLE … ENABLE ROW LEVEL SECURITY) puis écrire des politiques par propriétaire ou par permission admin.', items);
  if f is not null then r := r || f; end if;

  -- 2. Politiques d'écriture permissives (USING / CHECK = true) ouvertes aux comptes de l'app
  select coalesce(jsonb_agg(jsonb_build_object('name',tablename||' · '||policyname,'note',cmd) order by tablename,policyname),'[]') into items
  from pg_policies where schemaname='public' and cmd in ('INSERT','UPDATE','DELETE','ALL')
    and (qual='true' or with_check='true') and roles && array['anon','authenticated','public']::name[];
  f := admin._finding('policy_open_write','high','Accès aux données','Politiques d''écriture sans condition',
    'Une politique « true » autorise tous les comptes concernés à écrire sur toute la table.',
    'Restreindre la condition (propriétaire, rôle admin) ou limiter la politique au rôle service_role.', items);
  if f is not null then r := r || f; end if;

  -- 3. Vues exécutées avec les droits du propriétaire (contournent la RLS) lisibles depuis l'API
  select coalesce(jsonb_agg(jsonb_build_object('name',c.relname,'note',
      case when has_table_privilege('anon',c.oid,'SELECT') then 'lisible sans connexion' else 'lisible par tout compte connecté' end) order by c.relname),'[]') into items
  from pg_class c
  where c.relnamespace='public'::regnamespace and c.relkind in ('v','m')
    and not coalesce(c.reloptions @> array['security_invoker=true'],false)
    and not exists (select 1 from pg_depend d where d.objid=c.oid and d.deptype='e')
    and (has_table_privilege('anon',c.oid,'SELECT') or has_table_privilege('authenticated',c.oid,'SELECT'));
  f := admin._finding('view_bypass_rls','high','Accès aux données','Vues qui contournent la RLS',
    'Ces vues s''exécutent avec les droits du propriétaire : elles exposent leurs données même si les tables sources sont protégées.',
    'ALTER VIEW … SET (security_invoker = true), ou retirer SELECT à anon/authenticated si seules des fonctions serveur les utilisent.', items);
  if f is not null then r := r || f; end if;

  -- 4. Fonctions SECURITY DEFINER sans search_path figé
  select coalesce(jsonb_agg(jsonb_build_object('name',n.nspname||'.'||p.proname,'note',null) order by n.nspname,p.proname),'[]') into items
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','admin','docs') and p.prosecdef and p.prokind='f'
    and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')
    and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
  f := admin._finding('definer_search_path','medium','Fonctions serveur','Fonctions SECURITY DEFINER sans search_path figé',
    'Sans search_path explicite, une fonction à privilèges élevés peut être détournée par un objet homonyme.',
    'ALTER FUNCTION … SET search_path = public, pg_temp (ajuster selon les schémas utilisés).', items);
  if f is not null then r := r || f; end if;

  -- 5. Fonctions admin joignables sans connexion
  select coalesce(jsonb_agg(jsonb_build_object('name','admin.'||p.proname,'note',null) order by p.proname),'[]') into items
  from pg_proc p where p.pronamespace='admin'::regnamespace and p.prokind='f'
    and has_function_privilege('anon',p.oid,'EXECUTE') and has_schema_privilege('anon','admin','USAGE');
  f := admin._finding('admin_fn_anon','critical','Fonctions serveur','Fonctions d''administration appelables sans connexion',
    'Le schéma admin est accessible au rôle anonyme.','REVOKE USAGE ON SCHEMA admin FROM anon et EXECUTE sur ces fonctions.', items);
  if f is not null then r := r || f; end if;

  -- 6. Fonctions SECURITY DEFINER du schéma public appelables sans connexion
  select coalesce(jsonb_agg(jsonb_build_object('name','public.'||p.proname,'note',null) order by p.proname),'[]') into items
  from pg_proc p where p.pronamespace='public'::regnamespace and p.prosecdef and p.prokind='f'
    and has_function_privilege('anon',p.oid,'EXECUTE')
    and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e');
  f := admin._finding('definer_anon','medium','Fonctions serveur','Fonctions à privilèges élevés appelables sans connexion',
    'Par défaut PostgreSQL accorde EXECUTE à tout le monde. Une fonction qui lit ou écrit des données doit être réservée aux comptes connectés.',
    'REVOKE EXECUTE ON FUNCTION … FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated (sauf fonctions volontairement publiques : inscription, e-mail…).', items);
  if f is not null then r := r || f; end if;

  -- 7. Buckets de stockage publics
  select coalesce(jsonb_agg(jsonb_build_object('name',b.id,'note',
      case when b.id ~* '(kyc|identit|piece|passport|document|cni|id_)' then 'nom évoquant des pièces d''identité' else 'bucket public' end) order by b.id),'[]') into items
  from storage.buckets b where b.public;
  f := admin._finding('bucket_public','high','Stockage','Buckets de stockage publics',
    'Tout fichier d''un bucket public est lisible par quiconque connaît son URL. Les pièces d''identité et justificatifs ne doivent jamais y être.',
    'Passer le bucket en privé et servir les fichiers par URL signée à durée limitée.', items);
  if f is not null then r := r || f; end if;

  -- 8. Comptes admin sans double authentification
  select coalesce(jsonb_agg(jsonb_build_object('name',coalesce(u.full_name,u.email),'note',ro.role_name) order by ro.role_name,u.full_name),'[]') into items
  from admin.users au join public.users u on u.id_user=au.user_id join admin.roles ro on ro.id_role=au.role_id
  where au.is_active and au.revoked_at is null
    and not exists (select 1 from auth.mfa_factors m where m.user_id=u.auth_id and m.status='verified');
  f := admin._finding('admin_no_mfa','high','Comptes administrateurs','Comptes administrateurs sans 2FA',
    'Un mot de passe volé suffirait pour accéder aux données sensibles.','Faire activer la double authentification (Paramètres du compte) avant la date limite de sécurité.', items);
  if f is not null then r := r || f; end if;

  -- 9. Super administrateurs : aucun / un seul / trop
  select jsonb_build_array(jsonb_build_object('name','Super administrateurs actifs','note',count(*)::text||' compte(s)')) into items
  from admin.users au join admin.roles ro on ro.id_role=au.role_id where ro.role_name='SUPER_ADMIN' and au.is_active and au.revoked_at is null
  having count(*) <> 2 and count(*) <> 3;
  f := admin._finding('super_admin_count','low','Comptes administrateurs','Nombre de Super administrateurs hors plage recommandée',
    'Recommandé : 2 à 3 comptes de confiance avec 2FA, pour ne pas dépendre d''une seule personne ni multiplier les accès totaux.',
    'Ajouter un second Super administrateur de confiance, ou retirer les comptes superflus.', items);
  if f is not null then r := r || f; end if;

  -- 10. Comptes admin inactifs depuis plus de 90 jours
  select coalesce(jsonb_agg(jsonb_build_object('name',coalesce(u.full_name,u.email),'note',coalesce(to_char(a.last_sign_in_at,'DD/MM/YYYY'),'jamais connecté')) order by u.full_name),'[]') into items
  from admin.users au join public.users u on u.id_user=au.user_id left join auth.users a on a.id=u.auth_id
  where au.is_active and au.revoked_at is null and (a.last_sign_in_at is null or a.last_sign_in_at < now() - interval '90 days');
  f := admin._finding('admin_dormant','low','Comptes administrateurs','Accès administrateurs dormants (> 90 jours)',
    'Un accès inutilisé est une surface d''attaque inutile.','Révoquer l''accès depuis « Rôles et accès ».', items);
  if f is not null then r := r || f; end if;

  -- 11. Cohérence RBAC : permissions ou rôles orphelins
  select coalesce(jsonb_agg(jsonb_build_object('name',x.role_name||' → '||x.permission,'note',x.why)),'[]') into items
  from (select rp.role_name, rp.permission, 'permission inconnue' why from admin.role_permissions rp
          where not exists (select 1 from admin.permissions p where p.code=rp.permission)
        union all
        select rp.role_name, rp.permission, 'rôle inconnu' from admin.role_permissions rp
          where not exists (select 1 from admin.roles r2 where r2.role_name=rp.role_name)) x;
  f := admin._finding('rbac_orphans','medium','Cohérence','Droits orphelins dans la matrice des permissions',
    'Des lignes de la matrice pointent vers un rôle ou une permission qui n''existe plus.','Supprimer ces lignes de admin.role_permissions.', items);
  if f is not null then r := r || f; end if;

  -- 12. Tâches planifiées en échec (24 h)
  select coalesce(jsonb_agg(jsonb_build_object('name',j.jobname,'note',x.n||' échec(s)') order by j.jobname),'[]') into items
  from (select jobid, count(*) n from cron.job_run_details where status='failed' and start_time > now() - interval '24 hours' group by jobid) x
  join cron.job j on j.jobid=x.jobid;
  f := admin._finding('cron_failed','medium','Cohérence','Tâches planifiées en échec (24 h)',
    'Une tâche qui échoue peut laisser des missions, paiements ou rappels sans traitement.','Consulter cron.job_run_details pour le message d''erreur.', items);
  if f is not null then r := r || f; end if;

  -- 13. Coordonnées d'artisans lisibles par tout compte connecté
  select jsonb_build_array(jsonb_build_object('name','users','note','email / téléphone des profils ARTISAN')) into items
  where exists (select 1 from pg_policies where schemaname='public' and tablename='users' and cmd='SELECT' and roles && array['authenticated','public']::name[]
                  and qual ilike '%ARTISAN%')
    and (has_column_privilege('authenticated','public.users','email','SELECT') or has_column_privilege('authenticated','public.users','phone_number','SELECT'));
  f := admin._finding('pii_broad_read','medium','Données personnelles','Coordonnées des artisans lisibles par tous les comptes connectés',
    'La règle de lecture de users expose les lignes ARTISAN en entier, y compris e-mail et téléphone (contournement possible de la plateforme).',
    'Limiter les colonnes lisibles (vue publique sans coordonnées) ou ne montrer e-mail/téléphone qu''aux parties d''une mission.', items);
  if f is not null then r := r || f; end if;

  return r;
end
$fn$;

create or replace function admin._security_scan_store(p_trigger text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $fn$
declare v jsonb; c jsonb; s int; v_id bigint; ex jsonb;
begin
  v := admin._security_findings();
  select coalesce(jsonb_object_agg(fingerprint,true),'{}') into ex from admin.security_exceptions;
  -- score calculé sur les éléments non acceptés (3 éléments max par contrôle)
  select jsonb_build_object(
    'critical', count(*) filter (where severity='critical'), 'high', count(*) filter (where severity='high'),
    'medium', count(*) filter (where severity='medium'), 'low', count(*) filter (where severity='low')),
    greatest(0, 100 - coalesce(sum(least(open_n,3) * case severity when 'critical' then 25 when 'high' then 10 when 'medium' then 3 else 1 end),0)::int)
  into c, s
  from (select f->>'severity' severity,
          (select count(*) from jsonb_array_elements(f->'items') i where not (ex ? ((f->>'id')||'|'||(i->>'name')))) open_n
        from jsonb_array_elements(v) f) q where open_n > 0;
  if c is null then c := '{"critical":0,"high":0,"medium":0,"low":0}'; s := 100; end if;
  insert into admin.security_scans(run_by, trigger, score, counts, findings) values (p_by, p_trigger, s, c, v) returning admin.security_scans.id into v_id;
  delete from admin.security_scans where run_at < now() - interval '180 days';
  return jsonb_build_object('id', v_id, 'score', s, 'counts', c);
end
$fn$;

create or replace function admin.security_scan_run(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $fn$
begin
  perform admin._perm_assert(p_admin_id, array['manage_security']);
  return admin._security_scan_store('MANUAL', p_admin_id);
end
$fn$;

create or replace function admin.security_overview(p_admin_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $fn$
declare cur record; prev record; ex jsonb; fl jsonb; hist jsonb; exl jsonb;
begin
  perform admin._perm_assert(p_admin_id, array['manage_security']);
  select * into cur from admin.security_scans order by run_at desc limit 1;
  if cur.id is null then return jsonb_build_object('scan', null, 'history', '[]'::jsonb, 'exceptions', '[]'::jsonb); end if;
  select * into prev from admin.security_scans where id < cur.id order by run_at desc limit 1;
  select coalesce(jsonb_object_agg(fingerprint, jsonb_build_object('reason',reason,'at',accepted_at)),'{}') into ex from admin.security_exceptions;
  -- chaque élément : accepté ? nouveau depuis l'analyse précédente ?
  select coalesce(jsonb_agg(
      f || jsonb_build_object('items', (
        select coalesce(jsonb_agg(i || jsonb_build_object(
          'fp', (f->>'id')||'|'||(i->>'name'),
          'accepted', ex ? ((f->>'id')||'|'||(i->>'name')),
          'reason', ex->((f->>'id')||'|'||(i->>'name'))->>'reason',
          'isNew', prev.id is not null and not exists (
             select 1 from jsonb_array_elements(prev.findings) pf, jsonb_array_elements(pf->'items') pi
             where pf->>'id' = f->>'id' and pi->>'name' = i->>'name'))), '[]'::jsonb)
        from jsonb_array_elements(f->'items') i))
      order by case f->>'severity' when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end), '[]'::jsonb)
    into fl from jsonb_array_elements(cur.findings) f;
  select coalesce(jsonb_agg(jsonb_build_object('at',run_at,'score',score,'counts',counts,'trigger',trigger) order by run_at),'[]') into hist
    from (select * from admin.security_scans order by run_at desc limit 30) h;
  select coalesce(jsonb_agg(jsonb_build_object('fingerprint',e.fingerprint,'reason',e.reason,'at',e.accepted_at,
      'by', (select u.full_name from public.users u where u.id_user=e.accepted_by)) order by e.accepted_at desc),'[]') into exl from admin.security_exceptions e;
  return jsonb_build_object('scan', jsonb_build_object('id',cur.id,'runAt',cur.run_at,'trigger',cur.trigger,'score',cur.score,'counts',cur.counts,
      'previousScore', prev.score, 'findings', fl), 'history', hist, 'exceptions', exl);
end
$fn$;

create or replace function admin.security_exception_set(p_admin_id uuid, p_fingerprint text, p_reason text default null, p_remove boolean default false)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, admin as $fn$
begin
  perform admin._perm_assert(p_admin_id, array['manage_security']);
  if p_remove then
    delete from admin.security_exceptions where fingerprint = p_fingerprint;
  else
    if p_reason is null or length(btrim(p_reason)) < 10 then raise exception 'Justification requise (10 caractères minimum)' using errcode='22023'; end if;
    insert into admin.security_exceptions(fingerprint, reason, accepted_by) values (p_fingerprint, btrim(p_reason), p_admin_id)
    on conflict (fingerprint) do update set reason = excluded.reason, accepted_by = excluded.accepted_by, accepted_at = now();
  end if;
  return admin._security_scan_store('MANUAL', p_admin_id);
end
$fn$;

revoke all on function admin._finding(text,text,text,text,text,text,jsonb), admin._security_findings(), admin._security_scan_store(text,uuid) from public, anon, authenticated;
revoke all on function admin.security_scan_run(uuid), admin.security_overview(uuid), admin.security_exception_set(uuid,text,text,boolean) from public, anon;
grant execute on function admin.security_scan_run(uuid), admin.security_overview(uuid), admin.security_exception_set(uuid,text,text,boolean) to authenticated;

-- Analyse quotidienne (06:00 UTC)
select cron.schedule('security-scan-daily', '0 6 * * *', $$select admin._security_scan_store('CRON', null)$$);
