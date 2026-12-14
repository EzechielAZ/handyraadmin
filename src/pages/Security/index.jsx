import { useMemo, useState } from 'react'
import { ShieldCheck, ShieldAlert, AlertTriangle, AlertCircle, Info, Play, ChevronDown, ChevronRight, BellRing } from 'lucide-react'
import { Button, Modal, Spinner } from '../../components/ui'
import { Kpi } from '../Missions/missionsShared'
import { useSecurityOverview, useSecurityScan, useSecurityException } from '../../hooks/useSecurity'
import { ago } from '../Roles/rolesConfig'
import { formatDate } from '../../utils/formatters'
import m from '../Missions/Missions.module.css'
import s from './Security.module.css'

const SEV = {
  critical: { label: 'Critique', cls: 'sCritical' },
  high: { label: 'Élevée', cls: 'sHigh' },
  medium: { label: 'Moyenne', cls: 'sMedium' },
  low: { label: 'Faible', cls: 'sLow' },
}
const scoreTone = (v) => (v >= 90 ? 'success' : v >= 70 ? 'warning' : 'danger')

const Trend = ({ history }) => {
  if (!history || history.length < 2) return <span className={s.muted}>Pas encore assez d'analyses</span>
  const w = 260, h = 56, p = 4
  const pts = history.map((x, i) => [p + (i * (w - 2 * p)) / (history.length - 1), p + ((100 - x.score) / 100) * (h - 2 * p)])
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={s.trend} role="img" aria-label="Évolution du score">
      <polyline points={pts.map((q) => q.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={pts.at(-1)[0]} cy={pts.at(-1)[1]} r="3.5" fill="currentColor" />
    </svg>
  )
}

const Finding = ({ f, showAccepted, onAccept }) => {
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const items = f.items.filter((i) => showAccepted || !i.accepted)
  if (!items.length) return null
  const openN = f.items.filter((i) => !i.accepted).length
  const shown = all ? items : items.slice(0, 8)
  const sev = SEV[f.severity] || SEV.low
  return (
    <article className={`${s.card} ${s[sev.cls]}`}>
      <button type="button" className={s.cardHead} onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span className={`${s.sev} ${s[sev.cls + 'B']}`}>{sev.label}</span>
        <span className={s.title}>{f.title}</span>
        <span className={s.cat}>{f.category}</span>
        {items.some((i) => i.isNew && !i.accepted) && <span className={s.newB}>Nouveau</span>}
        <span className={s.count}>{openN}</span>
      </button>
      {open && (
        <div className={s.body}>
          <p>{f.detail}</p>
          <p className={s.fix}><b>Correction :</b> {f.fix}</p>
          <ul className={s.items}>
            {shown.map((i) => (
              <li key={i.fp} className={i.accepted ? s.accepted : ''}>
                <div className={s.itemMain}>
                  <code>{i.name}</code>
                  {i.note && <span className={s.note}>{i.note}</span>}
                  {i.isNew && !i.accepted && <span className={s.newB}>Nouveau</span>}
                  {i.accepted && <span className={s.okB} title={i.reason}>Risque accepté</span>}
                </div>
                {i.accepted ? <span className={s.reason}>{i.reason}</span>
                  : <button type="button" className={s.link} onClick={() => onAccept(i, f)}>Accepter le risque</button>}
              </li>
            ))}
          </ul>
          {items.length > 8 && <button type="button" className={s.link} onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir les ${items.length} éléments`}</button>}
        </div>
      )}
    </article>
  )
}

export default function Security() {
  const { data, isLoading, error } = useSecurityOverview()
  const scan = useSecurityScan()
  const exc = useSecurityException()
  const [sev, setSev] = useState('all')
  const [showAccepted, setShowAccepted] = useState(false)
  const [ask, setAsk] = useState(null)
  const [reason, setReason] = useState('')

  const sc = data?.scan
  const list = useMemo(() => (sc?.findings || []).filter((f) => sev === 'all' || f.severity === sev), [sc, sev])
  const fresh = useMemo(() => (sc?.findings || []).flatMap((f) => f.items.filter((i) => i.isNew && !i.accepted).map((i) => ({ f, i }))), [sc])
  const stale = sc && Date.now() - new Date(sc.runAt).getTime() > 36 * 3600 * 1000

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <div>
              <h1 className={s.h1}>Sécurité et cohérence</h1>
              <p className={s.sub}>{sc ? <>Dernière analyse {ago(sc.runAt)} · {sc.trigger === 'CRON' ? 'automatique' : 'manuelle'} · quotidienne à 06:00 UTC</> : 'Aucune analyse enregistrée'}</p>
            </div>
            <div className={m.actions}>
              <Button variant="primary" size="md" icon={Play} isLoading={scan.isPending} onClick={() => scan.mutate()}>Analyser maintenant</Button>
            </div>
          </div>
        </div>
      </header>

      <div className={m.content}>
        {isLoading ? <div className={m.loading}><Spinner size="lg" /></div>
          : error ? <div className={m.errorBox}><strong>Erreur :</strong> {error.message || 'Chargement impossible'}</div>
          : !sc ? <div className={m.panel}><div className={m.panelBody}>Aucune analyse pour l'instant. Lancez-en une avec « Analyser maintenant ».</div></div>
          : (<>
            {stale && <div className={s.alert}><AlertTriangle size={16} /> La dernière analyse date de plus de 36 h : l'analyse quotidienne ne semble plus s'exécuter. Lancez-en une manuellement et vérifiez la tâche « security-scan-daily ».</div>}
            {fresh.length > 0 && (
              <div className={s.alert}><BellRing size={16} />
                <span><b>{fresh.length} nouvelle{fresh.length > 1 ? 's' : ''} détection{fresh.length > 1 ? 's' : ''}</b> depuis l'analyse précédente : {fresh.slice(0, 3).map((x) => x.i.name).join(', ')}{fresh.length > 3 ? '…' : ''}</span>
              </div>)}
            <div className={m.stats}>
              <Kpi icon={sc.score >= 90 ? ShieldCheck : ShieldAlert} tone={scoreTone(sc.score)} label="Score de sécurité" value={`${sc.score}/100`}
                sub={sc.previousScore != null ? (sc.score === sc.previousScore ? 'Stable' : `${sc.score > sc.previousScore ? '+' : ''}${sc.score - sc.previousScore} depuis la précédente`) : 'Première analyse'} />
              <Kpi icon={AlertCircle} tone={sc.counts.critical ? 'danger' : 'success'} label="Critiques" value={sc.counts.critical} sub="À corriger immédiatement" />
              <Kpi icon={ShieldAlert} tone={sc.counts.high ? 'warning' : 'success'} label="Élevées" value={sc.counts.high} sub="À corriger rapidement" />
              <Kpi icon={AlertTriangle} tone="info" label="Moyennes" value={sc.counts.medium} sub="À planifier" />
              <Kpi icon={Info} label="Faibles" value={sc.counts.low} sub="Hygiène" />
            </div>

            <section className={m.panel}>
              <div className={m.panelHead}><span className={m.panelLabel}>Évolution du score</span><span className={m.panelHint}>{data.history.length} analyse(s)</span></div>
              <div className={`${m.panelBody} ${s.trendBox} ${s['t_' + scoreTone(sc.score)]}`}><Trend history={data.history} /></div>
            </section>

            <section className={m.panel}>
              <div className={m.panelHead}>
                <span className={m.panelLabel}>Constats</span>
                <div className={s.filters}>
                  {['all', 'critical', 'high', 'medium', 'low'].map((k) => (
                    <button key={k} type="button" className={`${s.chip} ${sev === k ? s.chipOn : ''}`} onClick={() => setSev(k)}>{k === 'all' ? 'Tous' : SEV[k].label}</button>
                  ))}
                  <label className={s.chk}><input type="checkbox" checked={showAccepted} onChange={(e) => setShowAccepted(e.target.checked)} /> Risques acceptés</label>
                </div>
              </div>
              <div className={m.panelBody}>
                {list.every((f) => f.items.every((i) => i.accepted) && !showAccepted)
                  ? <div className={s.clear}><ShieldCheck size={28} /> Aucune vulnérabilité détectée pour ce filtre.</div>
                  : <div className={s.list}>{list.map((f) => <Finding key={f.id} f={f} showAccepted={showAccepted} onAccept={(i, ff) => { setAsk({ fp: i.fp, name: i.name, title: ff.title }); setReason('') }} />)}</div>}
              </div>
            </section>

            {data.exceptions.length > 0 && (
              <section className={m.panel}>
                <div className={m.panelHead}><span className={m.panelLabel}>Risques acceptés</span><span className={m.panelHint}>Justifiés et tracés</span></div>
                <div className={m.panelBody}>
                  <ul className={s.items}>
                    {data.exceptions.map((e) => (
                      <li key={e.fingerprint}>
                        <div className={s.itemMain}><code>{e.fingerprint.replace('|', ' · ')}</code><span className={s.note}>{e.by || '—'} · {formatDate(e.at)}</span></div>
                        <span className={s.reason}>{e.reason}</span>
                        <button type="button" className={s.link} onClick={() => exc.mutate({ fingerprint: e.fingerprint, remove: true })}>Rétablir</button>
                      </li>))}
                  </ul>
                </div>
              </section>)}
          </>)}
      </div>

      <Modal isOpen={!!ask} onClose={() => setAsk(null)} title="Accepter ce risque ?" size="md"
        footer={<><Button variant="outline" onClick={() => setAsk(null)}>Annuler</Button>
          <Button variant="primary" isLoading={exc.isPending} disabled={reason.trim().length < 10}
            onClick={() => exc.mutate({ fingerprint: ask.fp, reason }, { onSuccess: () => setAsk(null) })}>Accepter</Button></>}>
        {ask && (<>
          <p><b>{ask.name}</b> — {ask.title}</p>
          <p className={s.muted}>Le constat sera masqué et exclu du score. La justification est conservée avec votre nom et la date.</p>
          <textarea className={s.ta} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pourquoi ce risque est acceptable (10 caractères minimum)" />
        </>)}
      </Modal>
    </div>
  )
}
