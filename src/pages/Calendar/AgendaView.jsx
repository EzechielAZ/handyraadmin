import React, { useMemo } from 'react'
import { CalendarX2, Zap, MapPin, User, UserX } from 'lucide-react'
import { Badge } from '../../components/ui'
import { formatCurrency } from '../../utils/formatters'
import { statusBadge, num } from '../Missions/missionsConfig'
import { addDays, dayKey, fmtDayLong, fmtTime, groupByDay, isToday } from './calendarUtils'
import { colorOf, isScheduled, needsArtisan } from './calendarShared'
import styles from './Calendar.module.css'

const AgendaView = ({ from, days, items, onOpen }) => {
  const byDay = useMemo(() => groupByDay(items), [items])
  const cols = useMemo(() => Array.from({ length: days }, (_, i) => addDays(from, i)), [from, days])
  const filled = cols.filter((d) => byDay.has(dayKey(d)))
  if (!filled.length) return <div className={styles.empty}><CalendarX2 size={28} /><b>Aucune mission sur cette période</b><span>Changez de période ou assouplissez les filtres.</span></div>
  return (
    <div className={styles.agenda}>
      {filled.map((d) => (
        <section key={dayKey(d)} className={styles.agDay}>
          <h3 className={isToday(d) ? styles.agToday : ''}>{fmtDayLong(d)}{isToday(d) && <em>Aujourd'hui</em>}<span>{byDay.get(dayKey(d)).length}</span></h3>
          <ul>
            {byDay.get(dayKey(d)).map((it) => {
              const s = statusBadge(it.status)
              return (
                <li key={it.id_mission}>
                  <button type="button" className={styles.agRow} style={{ '--c': colorOf(it.status) }} onClick={() => onOpen(it)}>
                    <span className={styles.agTime}>{fmtTime(it.at)}{!isScheduled(it) && <Zap size={11} aria-label="Immédiate" />}</span>
                    <span className={styles.agMain}>
                      <b>{it.title || it.category_name || 'Mission'}</b>
                      <span><User size={11} /> {it.client_name || '—'}{' · '}{needsArtisan(it) ? <i className={styles.warnTxt}><UserX size={11} /> Sans artisan</i> : (it.artisan_name || 'Non assigné')}</span>
                      {(it.zone || it.location_address) && <span><MapPin size={11} /> {it.zone || it.location_address}</span>}
                    </span>
                    <span className={styles.agSide}><Badge variant={s.color} size="sm" dot>{s.label}</Badge>{num(it.amount) > 0 && <em>{formatCurrency(num(it.amount))}</em>}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
export default AgendaView
