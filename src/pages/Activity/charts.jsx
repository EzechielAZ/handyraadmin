import { useMemo, useState } from 'react'
import s from './Activity.module.css'

const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const fmtDay = (d) => { const [, mo, da] = String(d).split('-'); return `${da}/${mo}` }

/** Courbe + aire SVG, survol = infobulle. rows: [{day, ...}] ; keys: [{key,label,color}] */
export const LineChart = ({ rows, keys, height = 180 }) => {
  const [hover, setHover] = useState(null)
  const W = 640, H = height, P = { l: 30, r: 8, t: 10, b: 22 }
  const max = useMemo(() => Math.max(1, ...rows.flatMap((r) => keys.map((k) => r[k.key] || 0))), [rows, keys])
  if (!rows.length) return <p className={s.empty}>Aucune donnée.</p>
  const x = (i) => P.l + (rows.length === 1 ? 0 : (i / (rows.length - 1)) * (W - P.l - P.r))
  const y = (v) => P.t + (1 - v / max) * (H - P.t - P.b)
  const path = (k) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[k] || 0).toFixed(1)}`).join(' ')
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t))
  const step = Math.max(1, Math.ceil(rows.length / 8))
  return (
    <div className={s.chart}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(rows.length - 1, Math.round(((px - P.l) / (W - P.l - P.r)) * (rows.length - 1))))) }}>
        {ticks.map((t) => <g key={t}><line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className={s.grid} /><text x={P.l - 6} y={y(t) + 3} textAnchor="end" className={s.axis}>{t}</text></g>)}
        {rows.map((r, i) => (i % step === 0 ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className={s.axis}>{fmtDay(r.day)}</text> : null))}
        {keys.map((k, ki) => (
          <g key={k.key}>
            {ki === 0 && <path d={`${path(k.key)} L${x(rows.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={k.color} opacity=".08" />}
            <path d={path(k.key)} fill="none" stroke={k.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}
        {hover !== null && <g><line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} className={s.cursor} />{keys.map((k) => <circle key={k.key} cx={x(hover)} cy={y(rows[hover][k.key] || 0)} r="3.5" fill={k.color} />)}</g>}
      </svg>
      {hover !== null && (
        <div className={s.tip} style={{ left: `${(x(hover) / W) * 100}%` }}>
          <b>{fmtDay(rows[hover].day)}</b>
          {keys.map((k) => <span key={k.key}><i style={{ background: k.color }} />{k.label} <b>{rows[hover][k.key] || 0}</b></span>)}
        </div>
      )}
      <div className={s.legend}>{keys.map((k) => <span key={k.key}><i style={{ background: k.color }} />{k.label}</span>)}</div>
    </div>
  )
}

/** Carte de chaleur jour de semaine × heure (heure locale Cotonou). */
export const Heatmap = ({ cells }) => {
  const { grid, max, peak } = useMemo(() => {
    const g = Array.from({ length: 7 }, () => Array(24).fill(0))
    let mx = 0, pk = null
    cells.forEach((c) => { g[c.dow][c.hour] = c.n; if (c.n > mx) { mx = c.n; pk = c } })
    return { grid: g, max: mx, peak: pk }
  }, [cells])
  if (!max) return <p className={s.empty}>Pas encore de données.</p>
  return (
    <div>
      <div className={s.heat}>
        <span />
        {Array.from({ length: 24 }, (_, h) => <em key={h}>{h % 3 === 0 ? `${h}h` : ''}</em>)}
        {grid.map((row, d) => [
          <strong key={`l${d}`}>{DOW[d]}</strong>,
          ...row.map((n, h) => <i key={`${d}-${h}`} title={`${DOW[d]} ${h}h : ${n} session(s)`} style={{ background: n ? `color-mix(in srgb, var(--accent) ${Math.round(12 + (n / max) * 88)}%, transparent)` : undefined }} />),
        ])}
      </div>
      {peak && <p className={s.peak}>Pic : <b>{DOW[peak.dow]} vers {peak.hour}h</b> ({peak.n} sessions)</p>}
    </div>
  )
}

/** Barres horizontales. rows: [{label, n, sub?}] */
export const HBars = ({ rows, empty = 'Aucune donnée.' }) => {
  const max = Math.max(1, ...rows.map((r) => r.n))
  if (!rows.length) return <p className={s.empty}>{empty}</p>
  return (
    <div className={s.hbars}>
      {rows.map((r, i) => (
        <div key={i} className={s.hrow}>
          <span title={r.label}>{r.label}</span>
          <div><u style={{ width: `${(r.n / max) * 100}%` }} /></div>
          <b>{r.n}{r.sub ? <em>{r.sub}</em> : null}</b>
        </div>
      ))}
    </div>
  )
}

export const dur = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : `${Math.round((sec || 0) / 60)} min`)
