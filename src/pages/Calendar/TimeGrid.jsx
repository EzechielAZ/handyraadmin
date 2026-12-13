import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { addDays, dayKey, groupByDay, isToday, layoutDay, fmtDayShort, fmtTime } from './calendarUtils'
import { STATUS, STATUS_ORDER } from '../Missions/missionsConfig'
import { colorOf, isScheduled, needsArtisan } from './calendarShared'
import { Zap, UserX, AlertTriangle } from 'lucide-react'
import styles from './Calendar.module.css'

const HOUR = 48
const HOURS = Array.from({ length: 24 }, (_, h) => h)

/* Liste complète d'une pile de missions simultanées, en portail (jamais coupée par la grille) */
const StackPopover = ({ pop, onOpen, onClose }) => {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    const out = (e) => { if (!e.target.closest?.(`.${styles.popover}`)) onClose() }
    document.addEventListener('keydown', esc); document.addEventListener('mousedown', out)
    window.addEventListener('resize', onClose); document.addEventListener('scroll', onClose, true)
    return () => { document.removeEventListener('keydown', esc); document.removeEventListener('mousedown', out); window.removeEventListener('resize', onClose); document.removeEventListener('scroll', onClose, true) }
  }, [onClose])
  const w = 300
  const left = Math.min(Math.max(8, pop.rect.left), window.innerWidth - w - 8)
  const below = window.innerHeight - pop.rect.bottom > 260 || pop.rect.top < 260
  const style = below ? { left, top: pop.rect.bottom + 6, width: w } : { left, bottom: window.innerHeight - pop.rect.top + 6, width: w }
  return createPortal(
    <div className={styles.popover} style={style} role="dialog" aria-label="Missions simultanées">
      <div className={styles.popHead}><b>{pop.items.length} missions</b><span>{fmtTime(pop.items[0].at)} – {fmtTime(pop.items[pop.items.length - 1].at)}</span></div>
      <ul>
        {pop.items.map((it) => (
          <li key={it.id_mission}>
            <button type="button" style={{ '--c': colorOf(it.status) }} onClick={() => { onClose(); onOpen(it) }}>
              <i /><span className={styles.popTime}>{fmtTime(it.at)}</span>
              <span className={styles.popMain}><b>{it.title || it.category_name || 'Mission'}</b><em>{it.artisan_name || 'Sans artisan'} · {STATUS[it.status]?.label}</em></span>
              {!isScheduled(it) && <Zap size={10} />}
            </button>
          </li>
        ))}
      </ul>
    </div>, document.body)
}

const Stack = ({ st, onPick }) => {
  const counts = STATUS_ORDER.map((s) => [s, st.items.filter((i) => i.status === s).length]).filter(([, n]) => n)
  const sorted = [...st.items].sort((a, b) => new Date(a.at) - new Date(b.at))
  return (
    <button type="button" className={styles.stack} style={{ top: st.start * HOUR / 60, height: Math.max(HOUR - 4, (st.end - st.start) * HOUR / 60 - 4) }}
      onClick={(e) => onPick({ items: sorted, rect: e.currentTarget.getBoundingClientRect() })} title={`${st.items.length} missions entre ${fmtTime(sorted[0].at)} et ${fmtTime(sorted[sorted.length - 1].at)}`}>
      <span className={styles.stackTitle}>{st.items.length} missions</span>
      <span className={styles.stackDots}>{counts.map(([s, n]) => <span key={s} style={{ '--c': colorOf(s) }}><i />{n}</span>)}</span>
      <span className={styles.stackHint}>Voir la liste</span>
    </button>
  )
}

const TimeGrid = ({ from, days, items, onOpen, onDay }) => {
  const scroller = useRef(null)
  const [now, setNow] = useState(() => new Date())
  const [pop, setPop] = useState(null)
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
            const { events: laid, stacks } = layoutDay(byDay.get(dayKey(d)) || [], { maxLanes: days === 1 ? 4 : 2 })
            return (
              <div key={dayKey(d)} className={`${styles.tgCol} ${isToday(d) ? styles.tgColToday : ''}`}>
                {HOURS.map((h) => <i key={h} style={{ top: h * HOUR }} />)}
                {isToday(d) && <b className={styles.nowLine} style={{ top: (now.getHours() * 60 + now.getMinutes()) * HOUR / 60 }} />}
                {stacks.map((st) => <Stack key={st.start} st={st} onPick={setPop} />)}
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
      {pop && <StackPopover pop={pop} onOpen={onOpen} onClose={() => setPop(null)} />}
    </div>
  )
}
export default TimeGrid
