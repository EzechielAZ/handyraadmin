-- 033 : resynchronisation HPRE (wallet + historique) sans toucher à la formule calculate_hpre_score.
-- Cause : update_hpre_score() ne s'exécute que sur changement de données sources ; le score dépend aussi du temps.
create or replace function docs.sync_hpre_scores()
returns table(artisans int, wallets_maj int, historique int)
language plpgsql security definer set search_path = public as $$
declare a record; v numeric; n int := 0; w int := 0; h int := 0;
begin
  for a in select id_artisan from public.artisan_profiles loop
    n := n + 1;
    begin
      v := public.calculate_hpre_score(a.id_artisan);
      if v is null then continue; end if;
      update public.artisan_wallets set hpre_score = v, updated_at = now()
        where user_id = a.id_artisan and hpre_score is distinct from v;
      if found then w := w + 1; end if;
      insert into public.artisan_performance_stat_history (artisan_id, snapshot_date, hpre_score_at_date, created_at)
        values (a.id_artisan, current_date, v, now())
        on conflict (artisan_id, snapshot_date) do update
          set hpre_score_at_date = excluded.hpre_score_at_date, created_at = excluded.created_at;
      h := h + 1;
    exception when others then
      insert into public.trigger_error_logs (trigger_name, error_message, error_detail, user_id, created_at)
        values ('docs.sync_hpre_scores', sqlerrm, sqlstate, a.id_artisan, now());
    end;
  end loop;
  return query select n, w, h;
end $$;

-- Quotidien à 03:30 (après le refresh horaire de hpre_ranking)
select cron.unschedule('hpre-sync') where exists (select 1 from cron.job where jobname = 'hpre-sync');
select cron.schedule('hpre-sync', '30 3 * * *', $$select * from docs.sync_hpre_scores()$$);

-- Rattrapage immédiat
select * from docs.sync_hpre_scores();
