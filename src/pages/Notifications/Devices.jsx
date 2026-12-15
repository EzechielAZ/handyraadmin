import { useNotifDevices } from '../../hooks/useNotifCenter'
import { formatNumber } from '../../utils/formatters'
import { LazyBlock, Skeleton, ErrorBox } from './parts'
import { pct, fmtPct } from './notifConfig'
import s from './Notifications.module.css'

const ROLE = { ARTISAN: 'Artisans', CLIENT: 'Clients' }

const Body = () => {
  const q = useNotifDevices(true)
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <Skeleton h={260} />
  const d = q.data, tot = d.platforms.reduce((a, p) => a + p.n, 0)
  return (
    <>
      <div className={s.tiles}>
        <div className={`${s.tile} ${s.t_info}`}><span className={s.tl}>Appareils actifs</span><span className={s.tv}>{formatNumber(d.activeTokens)}</span><span className={s.ts}>jetons enregistrés</span></div>
        <div className={`${s.tile} ${d.staleTokens ? s.t_warn : s.t_ok}`}><span className={s.tl}>Jetons anciens</span><span className={s.tv}>{formatNumber(d.staleTokens)}</span><span className={s.ts}>sans mise à jour depuis 60 jours</span></div>
      </div>
      <div className={s.panel} style={{ marginTop: 14 }}>
        <div className={s.secHead}><h3>Couverture par profil</h3><span className={s.muted}>Comptes ayant un jeton push</span></div>
        <div className={s.bars}>
          {d.byRole.map((r) => (
            <div key={r.role} className={s.bRow} style={{ '--fc': 'var(--accent,#2563eb)' }}>
              <span>{ROLE[r.role] || r.role}</span>
              <div className={s.fBar}><div className={s.fFill} style={{ width: `${pct(r.withToken, r.total)}%` }} /></div>
              <span className={s.fv}><b>{r.withToken}</b> / {r.total} · {fmtPct(pct(r.withToken, r.total))}</span>
            </div>))}
        </div>
        <p className={s.note}>Les comptes sans jeton ne reçoivent que la notification dans l'application, jamais le push. Un taux faible vient en général d'utilisateurs qui n'ont pas autorisé les notifications ou n'ont pas rouvert l'app depuis la mise à jour.</p>
      </div>
      <div className={s.panel} style={{ marginTop: 14 }}>
        <div className={s.secHead}><h3>Plateformes</h3></div>
        <div className={s.bars}>
          {d.platforms.map((p) => (
            <div key={p.platform} className={s.bRow} style={{ '--fc': '#7c3aed' }}>
              <span style={{ textTransform: 'capitalize' }}>{p.platform}</span>
              <div className={s.fBar}><div className={s.fFill} style={{ width: `${pct(p.n, tot)}%` }} /></div>
              <span className={s.fv}><b>{p.n}</b> · {fmtPct(pct(p.n, tot))}</span>
            </div>))}
        </div>
      </div>
    </>
  )
}
export default function Devices() { return <LazyBlock height={260}>{() => <Body />}</LazyBlock> }
