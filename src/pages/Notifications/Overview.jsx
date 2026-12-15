import { useState } from 'react'
import { Send, Eye, MousePointerClick, Smartphone, ImageIcon, AlertTriangle } from 'lucide-react'
import { useNotifKpis, useNotifSeries } from '../../hooks/useNotifCenter'
import { formatNumber } from '../../utils/formatters'
import { LazyBlock, Skeleton, ErrorBox } from './parts'
import { pct, fmtPct } from './notifConfig'
import s from './Notifications.module.css'

const Delta = ({ cur, prev }) => {
  if (!prev) return null
  const d = Math.round(((cur - prev) / prev) * 100)
  return <span className={d >= 0 ? s.up : s.down}>{d >= 0 ? '+' : ''}{d} %</span>
}

const Tile = ({ icon: Icon, label, value, sub, tone = 'info', delta }) => (
  <div className={`${s.tile} ${s['t_' + tone]}`}>
    <span className={s.tl}><Icon size={13} />{label}</span>
    <span className={s.tv}>{value}</span>
    <span className={s.ts}>{delta} {sub}</span>
  </div>
)

const Kpis = ({ days }) => {
  const q = useNotifKpis(days, true)
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <div className={s.tiles}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={92} />)}</div>
  const k = q.data
  const seenR = pct(k.seen, k.sent), openR = pct(k.opened, k.sent), cov = pct(k.pushUsers, k.users), img = pct(k.withImage, k.sent)
  return (
    <>
      <div className={s.tiles}>
        <Tile icon={Send} label="Envoyées" value={formatNumber(k.sent)} delta={<Delta cur={k.sent} prev={k.prevSent} />} sub={`sur ${k.days} jours`} />
        <Tile icon={Eye} label="Vues" value={fmtPct(seenR)} tone={seenR >= 50 ? 'ok' : 'warn'} sub={`${formatNumber(k.seen)} notifications`} />
        <Tile icon={MousePointerClick} label="Ouvertes" value={fmtPct(openR)} tone={openR >= 10 ? 'ok' : 'warn'} sub={`${formatNumber(k.opened)} ouvertures`} />
        <Tile icon={Smartphone} label="Couverture push" value={fmtPct(cov)} tone={cov >= 60 ? 'ok' : 'warn'} sub={`${formatNumber(k.pushUsers)} / ${formatNumber(k.users)} comptes`} />
        <Tile icon={ImageIcon} label="Illustrées" value={fmtPct(img)} tone={img >= 90 ? 'ok' : 'warn'} sub="avec une image active" />
        <Tile icon={AlertTriangle} label="Erreurs d'envoi" value={formatNumber(k.errors7d)} tone={k.errors7d ? 'bad' : 'ok'} sub="7 derniers jours" />
      </div>
      <div className={`${s.panel} ${s.sec}`} style={{ marginTop: 14 }}>
        <div className={s.funnel}>
          {[['Envoyées', k.sent, 'var(--accent,#2563eb)'], ['Vues', k.seen, 'var(--success,#16a34a)'], ['Ouvertes', k.opened, '#7c3aed']].map(([l, v, c]) => (
            <div key={l} className={s.fRow} style={{ '--fc': c }}>
              <span>{l}</span>
              <div className={s.fBar}><div className={s.fFill} style={{ width: `${Math.max(pct(v, k.sent), v ? 1.5 : 0)}%` }} /></div>
              <span className={s.fv}><b>{formatNumber(v)}</b> · {fmtPct(pct(v, k.sent))}</span>
            </div>))}
        </div>
        <p className={s.note}>« Vue » = le téléphone a affiché la notification dans l'application ; « Ouverte » = la personne a touché la notification. Le taux de réception exact (accusés Expo/Google) n'est pas encore enregistré : l'envoi est tracé, pas la remise.</p>
      </div>
    </>
  )
}

const Chart = ({ days }) => {
  const q = useNotifSeries(days, true)
  const [hov, setHov] = useState(null)
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <Skeleton h={230} />
  const rows = q.data, W = 720, H = 200, pl = 8, pb = 22, pt = 10
  const max = Math.max(1, ...rows.map((r) => r.sent)), bw = (W - pl * 2) / rows.length
  const x = (i) => pl + i * bw + bw / 2, y = (v) => pt + (1 - v / max) * (H - pt - pb)
  const line = (k) => rows.map((r, i) => `${x(i)},${y(r[k])}`).join(' ')
  const lab = (d) => new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
  const step = Math.ceil(rows.length / 8)
  return (
    <div className={`${s.panel} ${s.chartWrap}`} onMouseLeave={() => setHov(null)}>
      <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Notifications par jour">
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={pl} x2={W - pl} y1={y(max * f)} y2={y(max * f)} className={s.cGrid} />)}
        {rows.map((r, i) => <rect key={r.d} x={pl + i * bw + 1} width={Math.max(bw - 2, 1)} y={y(r.sent)} height={H - pb - y(r.sent)} rx="2" className={`${s.cBar} ${hov === i ? s.cBarOn : ''}`} onMouseEnter={() => setHov(i)} />)}
        <polyline points={line('seen')} className={s.cSeen} vectorEffect="non-scaling-stroke" />
        <polyline points={line('opened')} className={s.cOpen} vectorEffect="non-scaling-stroke" />
        {rows.map((r, i) => (i % step === 0 ? <text key={r.d} x={x(i)} y={H - 6} textAnchor="middle" className={s.cAxis}>{lab(r.d)}</text> : null))}
      </svg>
      {hov != null && (
        <div className={s.tip} style={{ left: `${(x(hov) / W) * 100}%` }}>
          <b>{lab(rows[hov].d)}</b><br />{rows[hov].sent} envoyées · {rows[hov].seen} vues · {rows[hov].opened} ouvertes
        </div>)}
      <div className={s.legend}><span><i style={{ background: 'color-mix(in srgb,var(--accent,#2563eb) 35%,#eef0f3)' }} />Envoyées</span><span><i style={{ background: 'var(--accent,#2563eb)' }} />Vues</span><span><i style={{ background: 'var(--success,#16a34a)' }} />Ouvertes</span></div>
    </div>
  )
}

export default function Overview({ days }) {
  return (
    <>
      <section className={s.sec}><Kpis days={days} /></section>
      <LazyBlock title="Activité quotidienne" hint="Fuseau Bénin" height={230}>{() => <Chart days={days} />}</LazyBlock>
    </>
  )
}
