import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react'
import styles from './DatePicker.module.css'

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const pad = (n) => String(n).padStart(2, '0')
const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (v) => {
  if (!v) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(v)
  return m ? { y: +m[1], mo: +m[2] - 1, d: +m[3], h: m[4] ? +m[4] : 0, mi: m[5] ? +m[5] : 0 } : null
}
const fmt = (p, withTime) => {
  if (!p) return ''
  const s = `${pad(p.d)} ${SHORT[p.mo]} ${p.y}`
  return withTime ? `${s} · ${pad(p.h)}:${pad(p.mi)}` : s
}

/**
 * DatePicker — sélecteur de date (et d'heure) du dashboard.
 * value / onChange : 'YYYY-MM-DD' ou, avec withTime, 'YYYY-MM-DDTHH:mm' (même format que <input type="date|datetime-local">).
 */
const DatePicker = ({
  value, onChange, label, placeholder, withTime = false, required = false, disabled = false, error, hint,
  min, max, clearable = true, size = 'md', fullWidth = true, id, className = '',
}) => {
  const cur = useMemo(() => parse(value), [value])
  const today = new Date()
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => ({ y: (cur || { y: today.getFullYear() }).y, mo: (cur || { mo: today.getMonth() }).mo }))
  const [draft, setDraft] = useState({ h: cur?.h ?? 9, mi: cur?.mi ?? 0 })
  const [pos, setPos] = useState(null)
  const [tText, setTText] = useState(`${pad(cur?.h ?? 9)}:${pad(cur?.mi ?? 0)}`)
  const [tErr, setTErr] = useState('')
  const btn = useRef(null); const pop = useRef(null)
  const uid = id || `dp-${useRef(Math.random().toString(36).slice(2, 8)).current}`
  const minD = min ? parse(min) : null; const maxD = max ? parse(max) : null
  const key = (y, mo, d) => y * 10000 + mo * 100 + d
  const out = (y, mo, d) => (minD && key(y, mo, d) < key(minD.y, minD.mo, minD.d)) || (maxD && key(y, mo, d) > key(maxD.y, maxD.mo, maxD.d))

  const openIt = () => {
    if (disabled) return
    const base = cur || { y: today.getFullYear(), mo: today.getMonth() }
    setView({ y: base.y, mo: base.mo }); setDraft({ h: cur?.h ?? 9, mi: cur?.mi ?? 0 }); setTText(`${pad(cur?.h ?? 9)}:${pad(cur?.mi ?? 0)}`); setTErr(''); setOpen(true)
  }
  const close = useCallback(() => setOpen(false), [])

  // Positionnement (portail, ne se fait pas rogner par les tiroirs) — bottom-sheet sur mobile
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = btn.current?.getBoundingClientRect(); if (!r) return
      const w = 308; const h = pop.current?.offsetHeight || (withTime ? 420 : 360)
      const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8))
      const below = window.innerHeight - r.bottom
      const top = below >= h + 12 || below >= r.top ? r.bottom + 6 : Math.max(8, r.top - h - 6)
      setPos({ left, top, width: w })
    }
    place(); window.addEventListener('resize', place); window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, withTime])
  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) close() }
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); btn.current?.focus() } }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey, true) }
  }, [open, close])

  const emit = (y, mo, d, h = draft.h, mi = draft.mi) => {
    const ds = `${y}-${pad(mo + 1)}-${pad(d)}`
    onChange?.(withTime ? `${ds}T${pad(h)}:${pad(mi)}` : ds)
  }
  const pick = (d) => { emit(view.y, view.mo, d); if (!withTime) close() }
  const shift = (n) => setView((v) => { const t = new Date(v.y, v.mo + n, 1); return { y: t.getFullYear(), mo: t.getMonth() } })
  const setTime = (h, mi) => { setDraft({ h, mi }); if (cur) emit(cur.y, cur.mo, cur.d, h, mi) }
  const onTime = (e) => {
    let v = e.target.value.replace(/[^\d:]/g, '')
    if (/^\d{3,4}$/.test(v)) v = v.slice(0, v.length - 2) + ':' + v.slice(-2)
    else if (/^\d{2}$/.test(v) && e.nativeEvent.inputType !== 'deleteContentBackward') v += ':'
    setTText(v); setTErr('')
  }
  const commitTime = () => {
    const m = /^(\d{1,2}):?(\d{2})$/.exec(tText.trim())
    if (!m || +m[1] > 23 || +m[2] > 59) { setTErr('Heure invalide (00:00 – 23:59)'); return false }
    setTErr(''); setTText(`${pad(+m[1])}:${m[2]}`); setTime(+m[1], +m[2]); return true
  }
  const goToday = () => { const t = new Date(); setView({ y: t.getFullYear(), mo: t.getMonth() }); emit(t.getFullYear(), t.getMonth(), t.getDate()); if (!withTime) close() }

  const first = (new Date(view.y, view.mo, 1).getDay() + 6) % 7
  const dim = new Date(view.y, view.mo + 1, 0).getDate()
  const cells = [...Array(first).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)]
  const isSel = (d) => cur && cur.y === view.y && cur.mo === view.mo && cur.d === d
  const isToday = (d) => today.getFullYear() === view.y && today.getMonth() === view.mo && today.getDate() === d

  return (
    <div className={[styles.container, fullWidth ? styles.full : '', className].join(' ')}>
      {label && <label className={styles.label} htmlFor={uid}>{label}{required && <span className={styles.req}>*</span>}</label>}
      <div className={[styles.field, styles[size], open ? styles.focused : '', error ? styles.hasError : '', disabled ? styles.disabled : ''].join(' ')}>
        <button type="button" id={uid} ref={btn} className={styles.trigger} onClick={() => (open ? close() : openIt())} disabled={disabled}
          aria-haspopup="dialog" aria-expanded={open}>
          <Calendar size={16} className={styles.icon} />
          <span className={cur ? styles.value : styles.placeholder}>{cur ? fmt(cur, withTime) : (placeholder || (withTime ? 'Choisir date et heure' : 'Choisir une date'))}</span>
        </button>
        {clearable && cur && !disabled && (
          <button type="button" className={styles.clear} onClick={() => onChange?.('')} aria-label="Effacer"><X size={14} /></button>
        )}
      </div>
      {error ? <span className={styles.error}>{error}</span> : hint ? <span className={styles.hint}>{hint}</span> : null}

      {open && createPortal(
        <>
          <div className={styles.backdrop} onMouseDown={close} />
          <div ref={pop} className={styles.pop} role="dialog" aria-label="Calendrier"
            style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: 'hidden' }}>
            <div className={styles.head}>
              <button type="button" className={styles.nav} onClick={() => shift(-1)} aria-label="Mois précédent"><ChevronLeft size={18} /></button>
              <div className={styles.title}>{MONTHS[view.mo]} {view.y}</div>
              <button type="button" className={styles.nav} onClick={() => shift(1)} aria-label="Mois suivant"><ChevronRight size={18} /></button>
            </div>
            <div className={styles.grid}>
              {DAYS.map((d, i) => <span key={i} className={styles.dow}>{d}</span>)}
              {cells.map((d, i) => d === null ? <span key={i} /> : (
                <button key={i} type="button" disabled={!!out(view.y, view.mo, d)}
                  className={[styles.day, isSel(d) ? styles.sel : '', isToday(d) ? styles.today : ''].join(' ')}
                  onClick={() => pick(d)} aria-pressed={isSel(d)}>{d}</button>
              ))}
            </div>
            {withTime && (
              <div className={styles.time}>
                <label className={styles.timeLabel} htmlFor={uid + '-t'}>Heure</label>
                <div className={styles.tWrap}>
                  <input id={uid + '-t'} className={[styles.tInput, tErr ? styles.tBad : ''].join(' ')} inputMode="numeric"
                    placeholder="HH:mm" maxLength={5} value={tText} onChange={onTime} onBlur={commitTime}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitTime() } }} autoComplete="off" />
                  {tErr && <span className={styles.tErr}>{tErr}</span>}
                </div>
              </div>
            )}
            <div className={styles.foot}>
              <button type="button" className={styles.link} onClick={goToday}>Aujourd’hui</button>
              {withTime
                ? <button type="button" className={styles.ok} onClick={() => { if (!commitTime()) return; if (!cur) emit(view.y, view.mo, today.getMonth() === view.mo && today.getFullYear() === view.y ? today.getDate() : 1); close() }}>Valider</button>
                : cur && clearable && <button type="button" className={styles.link} onClick={() => { onChange?.(''); close() }}>Effacer</button>}
            </div>
          </div>
        </>, document.body)}
    </div>
  )
}
export default DatePicker
