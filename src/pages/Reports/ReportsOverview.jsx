import React from 'react'
import { Flag, Inbox, CheckCircle, Gauge, Timer, Siren, Scale, AlertTriangle, ChevronRight, Paperclip } from 'lucide-react'
import { Badge } from '../../components/ui'
import { formatDateTime } from '../../utils/formatters'
import { useReportsSection } from '../../hooks/useReportsAdmin'
import { TrendChart, Donut, HBars, Delta } from '../Missions/MissionCharts'
import { Kpi } from '../Missions/missionsShared'
import { RPanel, SkeletonChart } from './reportsShared'
import { STATUS, STATUS_COLOR_VAR, REASON, REASON_COLOR, ATTENTION, ATTENTION_SHORT, statusBadge, num, hoursLabel, pct, shortId } from './reportsConfig'
import m from '../Missions/Missions.module.css'
import styles from './Reports.module.css'

const count = (v) => String(Math.round(Number(v) || 0))

const AlertsBand = ({ onPick }) => {
  const q = useReportsSection('alerts')
  const alerts = q.data || []
  if (!alerts.length) return null
  return (
    <div className={m.alertBar} role="status" aria-label="Points d'attention">
      <div className={m.alertLead}><AlertTriangle size={14} /><span>À traiter</span><b>{alerts.reduce((s, a) => s + num(a.count), 0)}</b></div>
      <ul className={m.alertList}>
        {alerts.map((a) => (
          <li key={a.code} className={`${m.alertItem} ${m.alertClickable} ${m[`sev_${a.severity}`]}`}>
            <button type="button" className={m.alertBtn} title={`${ATTENTION[a.code] || a.code} — voir la liste`} onClick={() => onPick(a.code)}>
              <span className={m.alertLabel}><i />{ATTENTION_SHORT[a.code] || a.code}</span>
              <span className={m.alertFigures}><b>{a.count}</b><em>{hoursLabel(a.oldest_hours)}</em></span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

const Kpis = () => {
  const q = useReportsSection('kpis')
  if (q.isError) return <div className={m.errorBox}><strong>Erreur :</strong> {q.error?.message}</div>
  if (!q.data) return <div className={m.stats} aria-busy="true">{Array.from({ length: 8 }, (_, i) => <div key={i} className={m.stat}><span className={m.skelLine} style={{ height: 24, width: '60%' }} /></div>)}</div>
  const k = q.data.kpis || {}
  const p = q.data.compare ? q.data.kpis_prev || {} : {}
  const prev = (key) => (q.data.compare ? p[key] : undefined)
  return (
    <div className={m.stats}>
      <Kpi icon={Flag} label="Signalements" value={count(k.total)} delta={<Delta current={k.total} previous={prev('total')} />} sub={`${count(k.reporters)} signalant(s) · ${count(k.reported)} signalé(s)`} />
      <Kpi icon={Inbox} tone="warning" label="À traiter" value={count(k.backlog)} delta={<Delta current={k.backlog} previous={prev('backlog')} invert />}
        sub={`${count(k.open)} ouvert(s) · ${count(k.investigating)} en cours`} />
      <Kpi icon={CheckCircle} tone="success" label="Taux de clôture" value={k.close_rate != null ? `${k.close_rate} %` : '—'} delta={<Delta current={k.close_rate} previous={prev('close_rate')} />}
        sub={`${count(k.closed)} clôturé(s)`} />
      <Kpi icon={Gauge} tone="info" label="Taux de fondés" value={k.upheld_rate != null ? `${k.upheld_rate} %` : '—'} delta={<Delta current={k.upheld_rate} previous={prev('upheld_rate')} />}
        sub={`${count(k.resolved)} résolu(s) · ${count(k.dismissed)} rejeté(s)`} />
      <Kpi icon={Timer} tone="info" label="Délai de résolution" value={hoursLabel(k.median_resolution_hours)} delta={<Delta current={k.median_resolution_hours} previous={prev('median_resolution_hours')} invert />}
        sub={`Médiane · moyenne ${hoursLabel(k.avg_resolution_hours)}`} />
      <Kpi icon={Siren} tone="danger" label="Fraude / sécurité" value={count(k.priority)} delta={<Delta current={k.priority} previous={prev('priority')} invert />} sub="Signalements prioritaires" />
      <Kpi icon={Scale} tone="warning" label="Litiges liés" value={count(k.disputes)} delta={<Delta current={k.disputes} previous={prev('disputes')} invert />} sub={`${count(k.with_mission)} liés à une mission`} />
      <Kpi icon={Paperclip} label="Avec preuve" value={k.evidence_rate != null ? `${k.evidence_rate} %` : '—'} delta={<Delta current={k.evidence_rate} previous={prev('evidence_rate')} />}
        sub={`${count(k.with_evidence)} avec pièce jointe`} />
    </div>
  )
}

const Attention = ({ onOpen }) => (
  <RPanel span={6} section="attention" title="Signalements à traiter en priorité" hint="Instantané · 12 max">
    {(rows) => rows.length === 0 ? (
      <div className={m.okState}><CheckCircle size={16} /> Rien d'urgent : aucun signalement ne demande d'attention.</div>
    ) : (
      <ul className={m.attnList}>
        {rows.map((r) => {
          const s = statusBadge(r.status)
          return (
            <li key={r.id_report}>
              <button type="button" className={m.attnRow} onClick={() => onOpen(r)}>
                <span className={m.attnMain}>
                  <span className={m.attnTitle}>{REASON[r.reason_type] || 'Signalement'} · {r.reporter_name || 'Inconnu'} → {r.reported_name || 'Inconnu'}</span>
                  <span className={m.attnSub}>{ATTENTION_SHORT[r.attention_reason]} · {hoursLabel(r.age_hours)} · {r.description}</span>
                </span>
                <Badge variant={s.color} size="sm" dot>{s.label}</Badge>
                <ChevronRight size={14} className={m.attnChevron} />
              </button>
            </li>
          )
        })}
      </ul>
    )}
  </RPanel>
)

const ReportsOverview = ({ onOpen, onPick }) => (
  <>
    <AlertsBand onPick={onPick} />
    <Kpis />
    <div className={m.grid}>
      <RPanel span={4} section="timeseries" title="Évolution" hint="Déposés, résolus, rejetés" skeleton={<SkeletonChart height={240} />}>
        {(d) => <TrendChart data={d.points} bucket={d.bucket} format={count} series={[
          { key: 'created', label: 'Déposés', color: 'var(--accent)', area: true },
          { key: 'resolved', label: 'Résolus', color: 'var(--success)' },
          { key: 'dismissed', label: 'Rejetés', color: 'var(--text-3)' },
        ]} />}
      </RPanel>
      <RPanel span={2} center section="by_status" title="Répartition par statut" skeleton={<SkeletonChart height={150} />}>
        {(rows) => <Donut format={count} centerValue={rows.reduce((s, r) => s + num(r.count), 0)} centerLabel="Signalements"
          items={rows.map((r) => ({ label: STATUS[r.status]?.label || r.status, value: num(r.count), color: STATUS_COLOR_VAR[r.status] }))} />}
      </RPanel>
      <Attention onOpen={onOpen} />
      <RPanel span={3} section="funnel" title="Traitement" hint="Du dépôt à la décision" skeleton={<SkeletonChart height={150} />}>
        {(steps) => { const base = num(steps[0]?.count); return (
          <HBars valueFormat={count} items={steps.map((s, i) => ({ label: s.label, value: num(s.count),
            meta: i === 0 ? 'Référence' : `${pct(num(s.count), base)} % des signalements`, color: i === steps.length - 1 ? 'var(--success)' : 'var(--accent)' }))} />) }}
      </RPanel>
      <RPanel span={3} section="backlog" title="Ancienneté des dossiers à traiter" hint="Instantané" skeleton={<SkeletonChart height={150} />}>
        {(b) => <HBars valueFormat={count} color="var(--warning)" empty="Aucun dossier en attente"
          items={(b.buckets || []).map((x) => ({ label: x.label, value: num(x.open) + num(x.investigating), meta: `${num(x.open)} ouvert(s) · ${num(x.investigating)} en cours` }))} />}
      </RPanel>
      <RPanel span={6} section="by_reason" title="Motifs" hint="Volume, décisions et délai moyen" skeleton={<SkeletonChart height={120} />}>
        {(rows) => rows.length === 0 ? <div className={m.okState}>Aucun signalement sur la période.</div> : (
          <div className={styles.reasonGrid}>
            {rows.map((r) => (
              <div key={r.reason} className={styles.reasonCard}>
                <div className={styles.reasonHead}><Badge variant={REASON_COLOR[r.reason] || 'secondary'} size="sm">{REASON[r.reason] || r.reason}</Badge><b>{r.count}</b></div>
                <span>{r.open} à traiter · {r.resolved} fondé(s) · {r.dismissed} rejeté(s)</span>
                <span>{r.upheld_rate != null ? `${r.upheld_rate} % de fondés` : 'Pas encore de décision'} · {hoursLabel(r.avg_resolution_hours)}</span>
              </div>
            ))}
          </div>
        )}
      </RPanel>
    </div>
  </>
)

export default ReportsOverview
