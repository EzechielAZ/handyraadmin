import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, Users, MousePointerClick, Layers, LogOut, RefreshCw, Globe } from 'lucide-react'
import { adminRpc } from '../../lib/adminRpc'
import { Button, Select, Spinner } from '../../components/ui'
import { TrendChart, Donut, HBars, Delta } from '../Missions/MissionCharts'
import { Kpi } from '../Missions/missionsShared'
import { relativeTime } from '../Missions/missionsConfig'
import m from '../Missions/Missions.module.css'
import styles from './Analytics.module.css'

const PERIODS = [
  { value: '7', label: '7 derniers jours' }, { value: '30', label: '30 derniers jours' },
  { value: '90', label: '90 derniers jours' }, { value: '365', label: '12 derniers mois' },
]
const SITES = [{ id: 'all', label: 'Tout', v: null }, { id: 'landing', label: 'Site handyra.app', v: 'landing' }, { id: 'admin', label: 'Dashboard', v: 'admin' }]
const SITE_NAME = { landing: 'Site', admin: 'Dashboard' }
const DEVICE = { mobile: 'Mobile', tablet: 'Tablette', desktop: 'Ordinateur' }
const DEVICE_COLOR = { mobile: 'var(--accent)', tablet: 'var(--info)', desktop: 'var(--success)' }
const LANG = { fr: 'Français', en: 'Anglais' }
const nf = new Intl.NumberFormat('fr-FR')
const count = (v) => nf.format(Math.round(Number(v) || 0))

const Panel = ({ title, hint, span = 2, center, children }) => (
  <section className={`${m.panel} ${m[`s${span}`]}`}>
    <div className={m.panelHead}><span className={m.panelLabel}>{title}</span><span className={m.panelHint}>{hint}</span></div>
    <div className={`${m.panelBody} ${center ? m.panelCenter : ''}`}>{children}</div>
  </section>
)

export default function Analytics() {
  const [days, setDays] = useState('30')
  const [site, setSite] = useState('all')
  const v = SITES.find((s) => s.id === site).v
  const { data: d, isLoading, isFetching, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ['web-analytics', days, v],
    queryFn: () => adminRpc('web_analytics', { p_days: Number(days), p_site: v }),
    staleTime: 60_000, refetchInterval: 120_000,
  })
  const pv = d?.prev || {}
  const devTotal = (d?.devices || []).reduce((a, x) => a + x.sessions, 0)
  const bestDay = d ? [...d.daily].sort((a, b) => b.views - a.views)[0] : null

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Source des visites">
              {SITES.map((s) => (
                <button key={s.id} type="button" role="tab" aria-selected={site === s.id}
                  className={`${m.tab} ${site === s.id ? m.tabActive : ''}`} onClick={() => setSite(s.id)}>{s.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              <span className={m.updated} aria-live="polite">{dataUpdatedAt ? `Mis à jour ${relativeTime(dataUpdatedAt)}` : ''}</span>
              <div className={m.periodSelect}><Select size="md" options={PERIODS} value={days} onChange={setDays} /></div>
              <Button variant="outline" size="md" icon={RefreshCw} onClick={() => refetch()} isLoading={isFetching} aria-label="Rafraîchir" title="Rafraîchir" />
            </div>
          </div>
        </div>
      </header>

      <div className={m.content}>
        {isLoading ? <div className={m.loading}><Spinner size="lg" /></div>
          : error ? <div className={m.errorBox}><strong>Erreur :</strong> {error.message || 'Chargement impossible'}</div>
          : (<>
            <div className={`${m.stats} ${styles.kpis}`}>
              <Kpi icon={Users} label="Visites" value={count(d.sessions)} delta={<Delta current={d.sessions} previous={pv.sessions} />} sub="Sessions anonymes" />
              <Kpi icon={Eye} tone="info" label="Pages vues" value={count(d.views)} delta={<Delta current={d.views} previous={pv.views} />}
                sub={bestDay?.views ? `Pic : ${count(bestDay.views)} le ${bestDay.bucket.slice(8)}/${bestDay.bucket.slice(5, 7)}` : 'Aucune vue'} />
              <Kpi icon={MousePointerClick} tone="success" label="Clics" value={count(d.clicks)} delta={<Delta current={d.clicks} previous={pv.clicks} />} sub="Boutons et liens du site" />
              <Kpi icon={Layers} label="Pages par visite" value={d.pages_per_session ?? '—'} delta={<Delta current={d.pages_per_session} previous={pv.pages_per_session} />} sub="Profondeur de navigation" />
              <Kpi icon={LogOut} tone="warning" label="Taux de rebond" value={d.bounce_rate != null ? `${d.bounce_rate} %` : '—'}
                delta={<Delta current={d.bounce_rate} previous={pv.bounce_rate} invert />} sub="Visites d'une seule page" />
              <Kpi icon={Globe} tone="info" label="Origine principale" value={d.referrers[0]?.referrer?.replace(/^www\./, '') || 'Direct'}
                sub={d.referrers[0] ? `${count(d.referrers[0].sessions)} visite(s)` : 'Aucun site référent'} />
            </div>

            <div className={m.grid}>
              <Panel span={4} title="Évolution" hint={`${d.days} jours · comparé à la période précédente`}>
                <TrendChart data={d.daily} bucket="day" format={count} series={[
                  { key: 'views', label: 'Pages vues', color: 'var(--accent)', area: true },
                  { key: 'sessions', label: 'Visites', color: 'var(--success)' },
                  { key: 'clicks', label: 'Clics', color: 'var(--warning)' },
                ]} />
              </Panel>

              <Panel span={2} center title="Appareils" hint="Part des visites">
                <Donut format={count} centerValue={devTotal} centerLabel="Visites"
                  items={d.devices.map((x) => ({ label: DEVICE[x.device] || x.device, value: x.sessions, color: DEVICE_COLOR[x.device] }))} />
              </Panel>

              <Panel span={3} title="Pages les plus vues" hint="Top 10">
                <HBars valueFormat={count} empty="Pas encore de visites sur la période"
                  items={d.pages.map((p) => ({ label: p.path, value: p.views, meta: `${SITE_NAME[p.site]} · ${count(p.sessions)} visite(s)` }))} />
              </Panel>

              <Panel span={3} title="Clics les plus fréquents" hint="Site handyra.app">
                <HBars valueFormat={count} color="var(--success)" empty="Aucun clic enregistré sur la période"
                  items={d.clicked.map((c) => ({ label: c.label, value: c.clicks }))} />
              </Panel>

              <Panel span={3} title="Origine des visites" hint="Sites référents">
                <HBars valueFormat={count} color="var(--info)" empty="Surtout des accès directs"
                  items={d.referrers.map((r) => ({ label: r.referrer, value: r.sessions }))} />
              </Panel>

              <Panel span={3} title="Langue du navigateur" hint="Part des visites">
                <HBars valueFormat={count} color="var(--accent)" empty="Pas encore de données"
                  items={d.langs.map((l) => ({ label: LANG[l.lang] || l.lang.toUpperCase(), value: l.sessions }))} />
              </Panel>
            </div>

            <p className={styles.note}>Mesure anonyme : aucun cookie, aucune adresse IP, aucun identifiant qui suit le visiteur. Données conservées 180 jours.</p>
          </>)}
      </div>
    </div>
  )
}
