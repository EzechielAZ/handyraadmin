import React, { useEffect, useMemo, useRef, useState } from 'react'
import { addDays, dayKey, groupByDay, isToday, layoutDay, fmtDayShort, fmtTime } from './calendarUtils'
import { STATUS } from '../Missions/missionsConfig'
import { colorOf, isScheduled, needsArtisan } from './calendarShared'
import { Zap, UserX, AlertTriangle } from 'lucide-react'
import styles from './Calendar.module.css'

const HOUR = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

const TimeGrid = ({ from, days, items, onOpen, onDay }) => {
  const scroller = useRef(null)
  const [now, setNow] = useState(() => new Date())
  const cols = useMemo(() => Array.from({ length: days }, (_, i) => addDays(from, i)), [from, days])
  const byDay = useMemo(() => groupByDay(items), [items])

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const first = items.length ? Math.min(...items.map((i) => new Date(i.at).getHours())) : 7
    const target = cols.some(isToday) ? Math.max(0, now.getHours() - 2) : Math.max(0, Math.min(first, 8) - 1)
    if (scroller.current) scroller.current.scrollTop = target * HOUR
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, days])

  return (
    <div className={styles.tg}>
      <div className={styles.tgHead} style={{ gridTemplateColumns: `48px repeat(${days}, minmax(0, 1fr))` }}>
        <span />
        {cols.map((d) => (
          <button key={dayKey(d)} type="button" className={`${styles.tgDay} ${isToday(d) ? styles.tgToday : ''}`} onClick={() => onDay(d)}>
            {fmtDayShort(d)}<b>{(byDay.get(dayKey(d)) || []).length || ''}</b>
          </button>
        ))}
      </div>
      <div className={styles.tgScroll} ref={scroller}>
        <div className={styles.tgBody} style={{ gridTemplateColumns: `48px repeat(${days}, minmax(0, 1fr))`, height: HOUR * 24 }}>
          <div className={styles.tgHours}>{HOURS.map((h) => <span key={h} style={{ top: h * HOUR }}>{h ? `${h} h` : ''}</span>)}</div>
          {cols.map((d) => {
            const laid = layoutDay(byDay.get(dayKey(d)) || [])
            return (
              <div key={dayKey(d)} className={`${styles.tgCol} ${isToday(d) ? styles.tgColToday : ''}`}>
                {HOURS.map((h) => <i key={h} style={{ top: h * HOUR }} />)}
                {isToday(d) && <b className={styles.nowLine} style={{ top: (now.getHours() * 60 + now.getMinutes()) * HOUR / 60 }} />}
                {laid.map(({ it, start, lane, lanes }) => (
                  <button key={it.id_mission} type="button" className={`${styles.ev} ${isScheduled(it) ? '' : styles.evImm} ${it.status === 'CANCELLED' ? styles.chipDim : ''}`}
                    style={{ '--c': colorOf(it.status), top: start * HOUR / 60, left: `${(lane / lanes) * 100}%`, width: `calc(${100 / lanes}% - 3px)`, height: HOUR - 4 }}
                    onClick={() => onOpen(it)} title={`${fmtTime(it.at)} · ${it.title || ''}`}>
                    <span className={styles.evTime}>{fmtTime(it.at)} {!isScheduled(it) && <Zap size={9} />}{needsArtisan(it) && <UserX size={10} />}{it.attention_reason && <AlertTriangle size={10} />}</span>
                    <span className={styles.evTitle}>{it.title || it.category_name || 'Mission'}</span>
                    <span className={styles.evSub}>{it.artisan_name || 'Sans artisan'} · {STATUS[it.status]?.label}</span>
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
export default TimeGrid
