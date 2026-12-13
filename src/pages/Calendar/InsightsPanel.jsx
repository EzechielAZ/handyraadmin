import React from 'react'
import { AlertTriangle, UserX, Clock, CalendarClock, Swords, CheckCircle, ChevronRight, RefreshCw } from 'lucide-react'
import { useCalendarInsights } from '../../hooks/useCalendar'
import { Skeleton } from '../Missions/missionsShared'
import { fmtTime, fmtDayShort, relDay } from './calendarUtils'
import styles from './Calendar.module.css'

const ALERT = {
  UNASSIGNED_SOON: { label: 'À attribuer (48 h)', icon: UserX },
  LATE: { label: 'En retard', icon: Clock },
  STARTS_SOON: { label: 'Démarrent sous 2 h', icon: CalendarClock },
  CONFLICT: { label: "Conflits d'agenda", icon: Swords },
}

const Block = ({ title, icon: Icon, tone, children }) => (
  <section className={styles.block}>
    <h4 className={tone ? styles[`tone_${tone}`] : ''}>{Icon && <Icon size={13} />}{title}</h4>
    {children}
  </section>
)

const Mini = ({ m, onOpen, extra }) => (
  <li><button type="button" className={styles.mini} onClick={() => onOpen(m)}>
    <span className={styles.miniWhen}>{relDay(m.scheduled_at)}<b>{fmtTime(m.scheduled_at)}</b></span>
    <span className={styles.miniMain}><b>{m.title || m.category_name || 'Mission'}</b><span>{extra || m.client_name || ''}{m.zone ? ` · ${m.zone}` : ''}</span></span>
    <ChevronRight size={13} />
  </button></li>
)

const InsightsPanel = ({ onOpen, onDay, onAlert }) => {
  const q = useCalendarInsights()
  if (q.isError) return <aside className={styles.side}><div className={styles.inlineError}><span>{q.error?.message || 'Indisponible'}</span><button type="button" onClick={() => q.refetch()}><RefreshCw size={11} /> Réessayer</button></div></aside>
  if (!q.data) return <aside className={styles.side} aria-busy="true"><Skeleton lines={9} /></aside>
  const d = q.data
  const active = d.alerts.filter((a) => a.count > 0)
  const maxLoad = Math.max(1, ...d.load.map((x) => x.count))
  return (
    <aside className={styles.side} aria-label="Points d'attention">
      <Block title="À surveiller" icon={AlertTriangle}>
        {active.length === 0 ? <p className={styles.ok}><CheckCircle size={14} /> Rien à signaler sur les missions planifiées.</p> : (
          <div className={styles.alertPills}>
            {active.map((a) => { const A = ALERT[a.code]; return (
              <button key={a.code} type="button" className={`${styles.pill} ${styles[`sev_${a.severity}`]}`} onClick={() => onAlert(a.code)}>
                <A.icon size={12} />{A.label}<b>{a.count}</b></button>) })}
          </div>
        )}
      </Block>

      {d.late.length > 0 && <Block title="En retard" icon={Clock} tone="danger"><ul>{d.late.map((m) => <Mini key={m.id_mission} m={m} onOpen={onOpen} extra={m.artisan_name ? `Artisan : ${m.artisan_name}` : 'Sans artisan'} />)}</ul></Block>}
      {d.unassigned.length > 0 && <Block title="À attribuer" icon={UserX} tone="warning"><ul>{d.unassigned.map((m) => <Mini key={m.id_mission} m={m} onOpen={onOpen} />)}</ul></Block>}
      {d.conflicts.length > 0 && (
        <Block title="Conflits d'agenda" icon={Swords} tone="warning">
          <ul>{d.conflicts.map((c) => (
            <li key={c.a_id + c.b_id}><button type="button" className={styles.mini} onClick={() => onOpen({ id_mission: c.a_id })}>
              <span className={styles.miniMain}><b>{c.artisan_name}</b><span>{fmtDayShort(c.a_at)} {fmtTime(c.a_at)} et {fmtTime(c.b_at)} · moins de 2 h d'écart</span></span><ChevronRight size={13} /></button></li>))}</ul>
        </Block>
      )}

      <Block title="Prochaines missions planifiées" icon={CalendarClock}>
        {d.next.length ? <ul>{d.next.map((m) => <Mini key={m.id_mission} m={m} onOpen={onOpen} extra={m.artisan_name || 'Sans artisan'} />)}</ul> : <p className={styles.muted}>Aucune mission planifiée à venir.</p>}
      </Block>

      <Block title="Charge des 14 prochains jours">
        <div className={styles.load} role="img" aria-label="Missions planifiées par jour">
          {d.load.map((x) => {
            const dt = new Date(`${x.day}T12:00:00`)
            return (
              <button key={x.day} type="button" className={styles.loadCol} onClick={() => onDay(dt)} title={`${fmtDayShort(dt)} : ${x.count} mission(s)`}>
                <span style={{ height: `${x.count ? Math.max(14, (x.count / maxLoad) * 100) : 4}%`, opacity: x.count ? 1 : 0.25 }} />
                <i>{dt.getDate()}</i>
              </button>
            )
          })}
        </div>
      </Block>
    </aside>
  )
}
export default InsightsPanel
