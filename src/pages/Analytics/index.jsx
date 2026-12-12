import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, Users, MousePointerClick, RefreshCw } from 'lucide-react'
import { adminRpc } from '../../lib/adminRpc'
import { Spinner } from '../../components/ui'
import styles from './Analytics.module.css'

const PERIODS = [{ d: 7, l: '7 jours' }, { d: 30, l: '30 jours' }, { d: 90, l: '90 jours' }]
const SITES = [{ v: null, l: 'Tout' }, { v: 'landing', l: 'Site handyra.app' }, { v: 'admin', l: 'Dashboard' }]
const SITE_NAME = { landing: 'Site', admin: 'Dashboard' }
const DEVICE = { mobile: 'Mobile', tablet: 'Tablette', desktop: 'Ordinateur' }
const nf = new Intl.NumberFormat('fr-FR')

const Kpi = ({ icon: Icon, label, value }) => (
  <div className={styles.kpi}><span className={styles.kpiIcon}><Icon size={16} /></span><div><div className={styles.kpiValue}>{nf.format(value ?? 0)}</div><div className={styles.kpiLabel}>{label}</div></div></div>
)

const List = ({ title, rows, empty = 'Pas encore de données', render }) => (
  <section className={styles.card}>
    <h3>{title}</h3>
    {rows?.length ? <ul>{rows.map((r, i) => <li key={i}>{render(r)}</li>)}</ul> : <p className={styles.empty}>{empty}</p>}
  </section>
)

export default function Analytics() {
  const [days, setDays] = useState(30)
  const [site, setSite] = useState(null)
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['web-analytics', days, site],
    queryFn: () => adminRpc('web_analytics', { p_days: days, p_site: site }),
    staleTime: 60_000,
  })
  const max = Math.max(1, ...(data?.daily || []).map((d) => d.views))
  const total = (data?.devices || []).reduce((a, d) => a + d.sessions, 0) || 1

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div><h1>Analytiques</h1><p>Visites anonymes : sans cookie, sans IP, sans identifiant persistant. Conservées 180 jours.</p></div>
        <button type="button" className={styles.refresh} onClick={() => refetch()} aria-label="Actualiser"><RefreshCw size={15} className={isFetching ? styles.spin : ''} /></button>
      </header>

      <div className={styles.filters}>
        <div className={styles.seg}>{SITES.map((s) => <button key={s.l} type="button" className={site === s.v ? styles.on : ''} onClick={() => setSite(s.v)}>{s.l}</button>)}</div>
        <div className={styles.seg}>{PERIODS.map((p) => <button key={p.d} type="button" className={days === p.d ? styles.on : ''} onClick={() => setDays(p.d)}>{p.l}</button>)}</div>
      </div>

      {isLoading ? <div className={styles.center}><Spinner size="lg" /></div>
        : error ? <p className={styles.err}>{error.message || 'Chargement impossible'}</p>
        : (<>
          <div className={styles.kpis}>
            <Kpi icon={Users} label="Visites (sessions)" value={data.sessions} />
            <Kpi icon={Eye} label="Pages vues" value={data.views} />
            <Kpi icon={MousePointerClick} label="Clics (site)" value={data.clicks} />
          </div>

          <section className={styles.card}>
            <h3>Pages vues par jour</h3>
            <div className={styles.chart} role="img" aria-label="Pages vues par jour">
              {data.daily.map((d) => (
                <div key={d.day} className={styles.col} title={`${new Date(d.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} : ${d.views} vues, ${d.sessions} visites`}>
                  <span style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }} />
                </div>
              ))}
            </div>
          </section>

          <div className={styles.grid}>
            <List title="Pages les plus vues" rows={data.pages} render={(r) => <><span className={styles.main}>{r.path}<em>{SITE_NAME[r.site]}</em></span><b>{nf.format(r.views)}</b></>} />
            <List title="Clics les plus fréquents" rows={data.clicked} render={(r) => <><span className={styles.main}>{r.label}<em>{r.path}</em></span><b>{nf.format(r.clicks)}</b></>} />
            <List title="Origine des visites" rows={data.referrers} empty="Surtout des accès directs" render={(r) => <><span className={styles.main}>{r.referrer}</span><b>{nf.format(r.sessions)}</b></>} />
            <List title="Appareils" rows={data.devices} render={(r) => <><span className={styles.main}>{DEVICE[r.device] || r.device}</span><b>{Math.round((r.sessions / total) * 100)} %</b></>} />
          </div>
        </>)}
    </div>
  )
}
