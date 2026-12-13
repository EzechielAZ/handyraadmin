import React, { useMemo } from 'react'
import { addDays, dayKey, groupByDay, isToday, weekdayShort, startOfWeek } from './calendarUtils'
import { EventChip } from './calendarShared'
import styles from './Calendar.module.css'

const MAX = 3

const MonthView = ({ from, anchor, items, onOpen, onDay }) => {
  const byDay = useMemo(() => groupByDay(items), [items])
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(from, i)), [from])
  const max = useMemo(() => Math.max(1, ...[...byDay.values()].map((v) => v.length)), [byDay])
  return (
    <div className={styles.month} role="grid" aria-label="Calendrier du mois">
      {days.slice(0, 7).map((d) => <div key={d.getDay()} className={styles.dow} role="columnheader">{weekdayShort(d)}</div>)}
      {days.map((d) => {
        const list = byDay.get(dayKey(d)) || []
        const out = d.getMonth() !== anchor.getMonth()
        const planned = list.filter((x) => x.mission_type === 'SCHEDULED').length
        return (
          <div key={dayKey(d)} role="gridcell" tabIndex={0} aria-label={`${d.toLocaleDateString('fr-FR', { dateStyle: 'full' })}, ${list.length} mission(s)`}
            className={`${styles.cell} ${out ? styles.cellOut : ''} ${isToday(d) ? styles.cellToday : ''}`}
            style={list.length ? { '--heat': Math.min(0.5, 0.08 + (list.length / max) * 0.42) } : undefined}
            onClick={() => onDay(d)} onKeyDown={(e) => { if (e.key === 'Enter') onDay(d) }}>
            <div className={styles.cellHead}>
              <span className={styles.dayNum}>{d.getDate()}</span>
              {list.length > 0 && <span className={styles.count} title={`${planned} planifiée(s) · ${list.length - planned} immédiate(s)`}>{list.length}</span>}
            </div>
            <div className={styles.cellBody}>
              {list.slice(0, MAX).map((it) => <EventChip key={it.id_mission} it={it} onOpen={onOpen} compact />)}
              {list.length > MAX && <button type="button" className={styles.more} onClick={(e) => { e.stopPropagation(); onDay(d) }}>+{list.length - MAX} autre(s)</button>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
export default MonthView
