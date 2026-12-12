import React from 'react'
import { ShieldAlert, Ban } from 'lucide-react'
import { Badge } from '../../components/ui'
import { formatDateTime } from '../../utils/formatters'
import { HBars } from '../Missions/MissionCharts'
import { Row } from '../Missions/missionsShared'
import { RPanel, SkeletonChart } from './reportsShared'
import { REASON, ROLE, DISPUTE, DOW, num, hoursLabel } from './reportsConfig'
import m from '../Missions/Missions.module.css'
import styles from './Reports.module.css'

const count = (v) => String(Math.round(Number(v) || 0))

const Heatmap = ({ cells }) => {
  const max = Math.max(1, ...cells.map((c) => num(c.count)))
  const get = (d, h) => num(cells.find((c) => c.dow === d && c.hour === h)?.count)
  return (
    <div className={styles.heat} role="img" aria-label="Signalements par jour et par heure">
      <div className={styles.heatGrid}>
        {DOW.map((label, i) => (
          <React.Fragment key={label}>
            <span className={styles.heatLabel}>{label}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const n = get(i + 1, h)
              return <i key={h} title={`${label} ${h} h : ${n}`} style={{ background: n ? `color-mix(in srgb, var(--accent) ${Math.max(14, (n / max) * 100)}%, transparent)` : 'var(--surface-2, #f1f5f9)' }} />
            })}
          </React.Fragment>
        ))}
        <span />{Array.from({ length: 24 }, (_, h) => <span key={h} className={styles.heatHour}>{h % 6 === 0 ? h : ''}</span>)}
      </div>
    </div>
  )
}

const PeopleList = ({ rows, kind }) => rows.length === 0 ? <div className={m.okState}>Aucune donnée sur la période.</div> : (
  <ul className={styles.people}>
    {rows.map((r) => (
      <li key={r.id_user || r.name}>
        <div><b>{r.name}</b><span>{ROLE[r.role?.toUpperCase?.()] || r.role || '—'}{kind === 'reported' && r.user_status && r.user_status !== 'ACTIVE' ? ` · ${r.user_status}` : ''}</span></div>
        <div className={styles.peopleNums}>
          <span title="Signalements"><b>{r.count}</b></span>
          {kind === 'reported'
            ? <Badge variant={num(r.upheld) ? 'danger' : 'secondary'} size="xs">{r.upheld} fondé(s)</Badge>
            : <Badge variant={num(r.dismissal_rate) >= 50 ? 'warning' : 'secondary'} size="xs">{r.dismissal_rate != null ? `${r.dismissal_rate} % rejetés` : 'en cours'}</Badge>}
        </div>
      </li>
    ))}
  </ul>
)

const ReportsAnalytics = () => (
  <div className={m.grid}>
    <RPanel span={3} section="resolution" title="Délai de résolution" hint="Dossiers clôturés" skeleton={<SkeletonChart height={150} />}>
      {(d) => num(d.closed) === 0 ? <div className={m.okState}>Aucun dossier clôturé sur la période.</div> : (
        <>
          <ul className={m.rows}>
            <Row label="Médiane" value={hoursLabel(d.median_hours)} strong /><Row label="Moyenne" value={hoursLabel(d.avg_hours)} />
            <Row label="90 % des dossiers en moins de" value={hoursLabel(d.p90_hours)} /><Row label="Dossiers clôturés" value={count(d.closed)} />
          </ul>
          <HBars valueFormat={count} color="var(--info)" items={d.buckets.map((b) => ({ label: b.label, value: num(b.count) }))} />
        </>
      )}
    </RPanel>

    <RPanel span={3} section="heatmap" title="Quand les signalements arrivent" hint="Jour × heure (Bénin)" skeleton={<SkeletonChart height={150} />}>
      {(cells) => cells.length ? <Heatmap cells={cells} /> : <div className={m.okState}>Aucune donnée sur la période.</div>}
    </RPanel>

    <RPanel span={3} section="top_reported" title="Personnes les plus signalées" hint="Top 8">{(rows) => <PeopleList rows={rows} kind="reported" />}</RPanel>
    <RPanel span={3} section="top_reporters" title="Signalants les plus actifs" hint="Top 8 · taux de rejet">{(rows) => <PeopleList rows={rows} kind="reporter" />}</RPanel>

    <RPanel span={2} section="roles" title="Qui signale qui" hint="Signalant → signalé">
      {(rows) => <HBars valueFormat={count} color="var(--accent)" empty="Aucune donnée"
        items={rows.map((r) => ({ label: `${ROLE[r.reporter_role] || r.reporter_role} → ${ROLE[r.reported_role] || r.reported_role}`, value: num(r.count), meta: `${r.resolved} fondé(s) · ${r.dismissed} rejeté(s)` }))} />}
    </RPanel>
    <RPanel span={2} section="by_category" title="Par catégorie de métier" hint="Via la mission liée">
      {(rows) => <HBars valueFormat={count} color="var(--info)" empty="Aucune donnée"
        items={rows.map((r) => ({ label: r.name, value: num(r.count), meta: `${r.upheld} fondé(s)` }))} />}
    </RPanel>
    <RPanel span={2} section="by_reason" title="Taux de fondés par motif" hint="Décisions rendues">
      {(rows) => <HBars valueFormat={(v) => `${v} %`} color="var(--success)" empty="Aucune décision rendue"
        items={rows.filter((r) => r.upheld_rate != null).map((r) => ({ label: REASON[r.reason] || r.reason, value: num(r.upheld_rate), meta: `${r.resolved + r.dismissed} décision(s)` }))} />}
    </RPanel>

    <RPanel span={6} section="sanctions" title="Litiges et sanctions des artisans" hint="Instantané">
      {(d) => {
        const disputes = Object.entries(d.disputes || {})
        return (
          <div className={styles.sanctions}>
            <div>
              <span className={m.panelLabel}>Litiges</span>
              {disputes.length === 0 ? <p className={m.okState}>Aucun litige.</p> : (
                <ul className={m.rows}>{disputes.map(([k, v]) => <Row key={k} label={DISPUTE[k] || k} value={`${v.count} · poids ${v.weight}`} />)}</ul>)}
              <span className={m.panelLabel}>Suspensions actives</span>
              {d.active?.length ? <ul className={m.rows}>{d.active.map((a) => <Row key={a.type} label={a.type} value={a.count} />)}</ul> : <p className={m.okState}>Aucune suspension active.</p>}
            </div>
            <div>
              <span className={m.panelLabel}><ShieldAlert size={12} /> Artisans à risque (litiges consécutifs)</span>
              {d.at_risk?.length ? <ul className={m.rows}>{d.at_risk.map((a) => <Row key={a.id_user} label={a.name} value={`${a.consecutive} consécutifs · poids ${a.weight}`} tone="warn" />)}</ul> : <p className={m.okState}>Aucun artisan à risque.</p>}
              <span className={m.panelLabel}><Ban size={12} /> Dernières suspensions</span>
              {d.recent?.length ? <ul className={m.rows}>{d.recent.map((s) => <Row key={s.id_suspension} label={`${s.artisan_name || 'Inconnu'} · ${s.suspension_type}`} value={formatDateTime(s.suspended_at)} />)}</ul> : <p className={m.okState}>Aucune suspension enregistrée.</p>}
            </div>
          </div>
        )
      }}
    </RPanel>
  </div>
)

export default ReportsAnalytics
