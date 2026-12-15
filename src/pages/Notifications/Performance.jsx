import { ImageIcon } from 'lucide-react'
import { useNotifBySubtype } from '../../hooks/useNotifCenter'
import { formatNumber } from '../../utils/formatters'
import { LazyBlock, LazyImg, Skeleton, ErrorBox } from './parts'
import { subLabel, pct, fmtPct } from './notifConfig'
import s from './Notifications.module.css'

const Mini = ({ v, color }) => (
  <div className={s.mini} style={{ '--mc': color }}><div className={s.miniBar}><div className={s.miniFill} style={{ width: `${Math.min(v, 100)}%` }} /></div><span>{fmtPct(v)}</span></div>
)

const List = ({ days }) => {
  const q = useNotifBySubtype(days, true)
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <Skeleton h={300} />
  if (!q.data.length) return <div className={s.panel}><span className={s.muted}>Aucune notification sur la période.</span></div>
  return (
    <div className={`${s.panel} ${s.perf}`}>
      <div className={`${s.pRow} ${s.pHead}`}><span /><span>Type</span><span>Envoyées</span><span>Vues</span><span>Ouvertes</span></div>
      {q.data.map((r) => (
        <div key={r.subtype} className={s.pRow}>
          <div className={s.thumb}>{r.image?.url ? <LazyImg src={r.image.url} alt="" className={s.thumbImg} /> : <ImageIcon size={16} />}</div>
          <div><b>{subLabel(r.subtype)}</b>{!r.image?.active && r.subtype !== '—' && <div className={s.noImg}>Sans image active</div>}</div>
          <span>{formatNumber(r.sent)}</span>
          <Mini v={pct(r.seen, r.sent)} color="var(--success,#16a34a)" />
          <Mini v={pct(r.opened, r.sent)} color="#7c3aed" />
        </div>))}
    </div>
  )
}

export default function Performance({ days }) {
  return <LazyBlock title="Performance par type" hint="Triés par volume" height={300}>{() => <List days={days} />}</LazyBlock>
}
