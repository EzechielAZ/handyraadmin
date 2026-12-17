import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, Activity as Act, Clock, Search, Briefcase, MessageSquare, UserPlus, Radio } from 'lucide-react'
import { useActivityOverview, useApiOverview } from '../../hooks/useActivity'
import { usePersistedTab } from '../../hooks/usePersistedTab'
import { Kpi } from '../Missions/missionsShared'
import { formatNumber } from '../../utils/formatters'
import { LineChart, Heatmap, HBars, dur } from './charts'
import m from '../Missions/Missions.module.css'
import s from './Activity.module.css'

const PERIODS = [{ id: 7, label: '7 j' }, { id: 30, label: '30 j' }, { id: 90, label: '90 j' }]
const delta = (a, b) => (b ? `${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)} % vs période préc.` : undefined)
const TABS = [{ id: 'audience', label: 'Audience' }, { id: 'search', label: 'Recherches' }, { id: 'screens', label: 'Écrans' }, { id: 'api', label: 'Requêtes API' }]
const SERIES = [
  { key: 'active_users', label: 'Utilisateurs actifs', color: '#1e3a5f' },
  { key: 'sessions', label: 'Sessions', color: '#2563eb' },
  { key: 'searches', label: 'Recherches', color: '#d97706' },
]
const SERIES2 = [
  { key: 'missions', label: 'Missions créées', color: '#16a34a' },
  { key: 'messages', label: 'Messages', color: '#7c3aed' },
  { key: 'signups', label: 'Inscriptions', color: '#dc2626' },
]

const ApiSection = ({ days }) => {
  const q = useApiOverview(days)
  const d = q.data
  if (q.isError) return <section className={s.panel}><h3>Requêtes API</h3><div className={s.err}>{q.error?.message}</div></section>
  if (!d) return <div className={s.sk} style={{ height: 220 }} aria-busy="true" />
  if (!d.total) return <section className={s.panel}><h3>Requêtes API</h3><div className={s.note}>Aucune requête archivée pour l'instant. L'archivage s'exécute toutes les 30 minutes dès que le jeton d'accès Supabase est configuré.</div></section>
  const rate = d.total ? ((d.errors / d.total) * 100).toFixed(2) : '0'
  return (
    <>
      <div className={m.stats}>
        <Kpi icon={Act} label="Requêtes archivées" value={formatNumber(d.total)} sub={`Dernier import ${d.last_ingest ? new Date(d.last_ingest).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}`} />
        <Kpi icon={Clock} label="Latence p95" value={`${d.p95_ms} ms`} sub="95 % des requêtes" />
        <Kpi icon={Radio} tone={d.errors ? 'danger' : 'success'} label="Erreurs serveur" value={formatNumber(d.errors)} sub={`${rate} % · ${d.client_errors} erreurs client`} />
        <Kpi icon={Users} label="Appareils" value={d.devices.map((x) => `${x.device} ${x.n}`).join(' · ') || '—'} />
      </div>
      <div className={s.three}>
        <section className={s.panel}><h3>Appels les plus fréquents</h3><HBars rows={d.top_endpoints.map((r) => ({ label: r.endpoint, n: r.n, sub: `${r.avg_ms} ms` }))} /></section>
        <section className={s.panel}><h3>Appels les plus lents <span>p95</span></h3><HBars rows={d.slowest.map((r) => ({ label: r.endpoint, n: r.p95_ms, sub: 'ms' }))} /></section>
        <section className={s.panel}><h3>Appels en échec</h3><HBars rows={d.failing.map((r) => ({ label: `${r.endpoint} (${r.status})`, n: r.n }))} empty="Aucun échec." /></section>
      </div>
      <section className={s.panel}><h3>Villes des utilisateurs actifs</h3><HBars rows={d.cities.map((r) => ({ label: r.city, n: r.n }))} /></section>
    </>
  )
}

export default function ActivityPage() {
  const nav = useNavigate()
  const [days, setDays] = usePersistedTab('activity:days', '30', ['7', '30', '90'])
  const [tab, setTab] = usePersistedTab('activity:tab', 'audience', TABS.map((x) => x.id))
  const q = useActivityOverview(Number(days))
  const d = q.data, k = d?.kpis

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Journal d'activité">
              {TABS.map((x) => (
                <button key={x.id} type="button" role="tab" aria-selected={tab === x.id}
                  className={`${m.tab} ${tab === x.id ? m.tabActive : ''}`} onClick={() => setTab(x.id)}>{x.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              <div className={s.seg} role="group" aria-label="Période">
                {PERIODS.map((p) => <button key={p.id} type="button" aria-pressed={String(p.id) === days} onClick={() => setDays(String(p.id))}>{p.label}</button>)}
              </div>
            </div>
          </div>
        </div>
      </header>
      <div className={m.content}>
        {q.isError && <div className={s.err}>{q.error?.message || 'Chargement impossible'} <button type="button" onClick={() => q.refetch()}>Réessayer</button></div>}
        {!d && !q.isError && <div className={s.sk} style={{ height: 420 }} aria-busy="true" />}
        {d && <>
          {tab === 'audience' && <>
          <div className={m.stats}>
            <Kpi icon={Radio} tone="success" label="En ligne maintenant" value={formatNumber(k.online_now)} sub="Heartbeat < 3 min" />
            <Kpi icon={Users} label="Utilisateurs actifs" value={formatNumber(k.active_users)} sub={delta(k.active_users, k.active_users_prev)} />
            <Kpi icon={Act} label="Sessions" value={formatNumber(k.sessions)} sub={delta(k.sessions, k.sessions_prev)} />
            <Kpi icon={Clock} label="Durée moyenne" value={dur(k.avg_session_sec)} sub="Par session" />
            <Kpi icon={Search} label="Recherches" value={formatNumber(k.searches)} sub={`${d.zero_result_searches} sans résultat`} />
            <Kpi icon={Briefcase} label="Missions créées" value={formatNumber(k.missions)} />
            <Kpi icon={MessageSquare} label="Messages" value={formatNumber(k.messages)} />
            <Kpi icon={UserPlus} label="Inscriptions" value={formatNumber(k.signups)} />
          </div>

          <div className={s.two}>
            <section className={s.panel}><h3>Audience <span>par jour (heure de Cotonou)</span></h3><LineChart rows={d.series} keys={SERIES} /></section>
            <section className={s.panel}><h3>Heures de pointe <span>sessions démarrées</span></h3><Heatmap cells={d.heatmap} /></section>
          </div>

          <section className={s.panel}><h3>Création et échanges <span>par jour</span></h3><LineChart rows={d.series} keys={SERIES2} height={160} /></section>

          </>}

          {tab === 'search' && <>
          <div className={s.three}>
            <section className={s.panel}><h3>Catégories recherchées</h3><HBars rows={d.top_categories.map((r) => ({ label: r.name, n: r.n }))} /></section>
            <section className={s.panel}><h3>Recherches fréquentes</h3><HBars rows={d.top_queries.filter((r) => r.n > 1).map((r) => ({ label: r.query, n: r.n, sub: `${r.avg_results ?? 0} rés.` }))} empty="Pas de requête répétée." /></section>
            <section className={s.panel}><h3>Utilisateurs les plus actifs</h3>
              <div className={s.hbars}>
                {d.top_users.length === 0 && <p className={s.empty}>Aucune donnée.</p>}
                {d.top_users.map((u) => (
                  <button key={u.id_user} type="button" className={s.hrow} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }} onClick={() => nav(`/users/${u.id_user}`)}>
                    <span>{u.full_name || 'Sans nom'}</span><span style={{ color: 'var(--text-3)', fontSize: 'var(--fs-sm)' }}>{dur(u.seconds)}</span><b>{u.sessions}</b>
                  </button>
                ))}
              </div>
            </section>
          </div>

          </>}

          {tab === 'screens' && <section className={s.panel}>
            <h3>Écrans les plus consultés <span>{d.events_total} événements</span></h3>
            {d.top_screens.length
              ? <HBars rows={d.top_screens.map((r) => ({ label: r.screen, n: r.n, sub: `${r.users} util.` }))} />
              : <div className={s.note}>Aucun événement d'écran reçu pour l'instant. L'app doit envoyer ses écrans consultés via la fonction <code>log_app_event</code> ; dès les premiers envois, les écrans et parcours apparaîtront ici et dans la fiche de chaque utilisateur.</div>}
          </section>}

          {tab === 'api' && <ApiSection days={Number(days)} />}
        </>}
      </div>
    </div>
  )
}
