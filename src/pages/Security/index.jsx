import { useMemo, useState } from 'react'
import { ShieldCheck, ShieldAlert, ShieldX, AlertOctagon, AlertTriangle, Info, Play, ChevronRight, BellRing, Wrench, Lightbulb, CheckCircle2, Clock, Undo2 } from 'lucide-react'
import { Button, Modal, Spinner } from '../../components/ui'
import { useSecurityOverview, useSecurityScan, useSecurityException } from '../../hooks/useSecurity'
import { ago } from '../Roles/rolesConfig'
import { formatDate } from '../../utils/formatters'
import m from '../Missions/Missions.module.css'
import s from './Security.module.css'

const SEV = {
  critical: { label: 'Critique', plural: 'Critiques', cls: 'critical', Icon: AlertOctagon, hint: 'Immédiat' },
  high: { label: 'Élevée', plural: 'Élevées', cls: 'high', Icon: ShieldAlert, hint: 'Cette semaine' },
  medium: { label: 'Moyenne', plural: 'Moyennes', cls: 'medium', Icon: AlertTriangle, hint: 'À planifier' },
  low: { label: 'Faible', plural: 'Faibles', cls: 'low', Icon: Info, hint: 'Hygiène' },
}
const verdict = (v, crit) => {
  if (crit > 0) return { t: 'Action immédiate requise', d: 'Au moins une faille critique expose des données.', cls: 'bad', Icon: ShieldX }
  if (v >= 90) return { t: 'Base solide', d: 'Aucune faille majeure détectée.', cls: 'good', Icon: ShieldCheck }
  if (v >= 70) return { t: 'Correct, à renforcer', d: 'Quelques points à traiter pour atteindre un niveau production.', cls: 'warn', Icon: ShieldAlert }
  return { t: 'Protection insuffisante', d: 'Des accès ouverts ou des comptes non protégés demandent une correction rapide.', cls: 'bad', Icon: ShieldX }
}

const Gauge = ({ value, cls }) => {
  const r = 54, c = 2 * Math.PI * r
  return (
    <div className={`${s.gauge} ${s['g_' + cls]}`} role="img" aria-label={`Score ${value} sur 100`}>
      <svg viewBox="0 0 128 128">
        <circle cx="64" cy="64" r={r} className={s.gTrack} />
        <circle cx="64" cy="64" r={r} className={s.gBar} strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} transform="rotate(-90 64 64)" />
      </svg>
      <div className={s.gText}><b>{value}</b><span>/ 100</span></div>
    </div>
  )
}

const Trend = ({ history }) => {
  if (!history || history.length < 2) return <div className={s.trendEmpty}>L'évolution apparaîtra après la deuxième analyse.</div>
  const w = 320, h = 70, p = 6
  const pts = history.map((x, i) => [p + (i * (w - 2 * p)) / (history.length - 1), p + ((100 - x.score) / 100) * (h - 2 * p)])
  const line = pts.map((q) => q.join(',')).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={s.trend} role="img" aria-label="Évolution du score">
      <polygon points={`${p},${h - p} ${line} ${w - p},${h - p}`} className={s.trendFill} />
      <polyline points={line} fill="none" className={s.trendLine} />
      <circle cx={pts.at(-1)[0]} cy={pts.at(-1)[1]} r="4" className={s.trendDot} />
    </svg>
  )
}

const Finding = ({ f, showAccepted, onAccept, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen)
  const [all, setAll] = useState(false)
  const items = f.items.filter((i) => showAccepted || !i.accepted)
  if (!items.length) return null
  const sev = SEV[f.severity] || SEV.low
  const openN = f.items.filter((i) => !i.accepted).length
  const newN = f.items.filter((i) => i.isNew && !i.accepted).length
  const shown = all ? items : items.slice(0, 8)
  return (
    <article className={`${s.card} ${s['c_' + sev.cls]} ${open ? s.cardOpen : ''}`}>
      <button type="button" className={s.cardHead} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={s.sevIcon}><sev.Icon size={18} /></span>
        <span className={s.headMain}>
          <span className={s.title}>{f.title}</span>
          <span className={s.meta}>{sev.label} · {f.category} · {openN} élément{openN > 1 ? 's' : ''}</span>
        </span>
        {newN > 0 && <span className={s.newB}>{newN} nouveau{newN > 1 ? 'x' : ''}</span>}
        <ChevronRight size={16} className={s.chev} />
      </button>
      {open && (
        <div className={s.body}>
          <div className={s.twoCol}>
            <div className={s.why}><span className={s.lbl}><Lightbulb size={13} /> Pourquoi c'est un risque</span><p>{f.detail}</p></div>
            <div className={s.how}><span className={s.lbl}><Wrench size={13} /> Comment corriger</span><p>{f.fix}</p></div>
          </div>
          <ul className={s.items}>
            {shown.map((i) => (
              <li key={i.fp} className={i.accepted ? s.accepted : ''}>
                <div className={s.itemMain}>
                  <code>{i.name}</code>
                  {i.note && <span className={s.note}>{i.note}</span>}
                  {i.isNew && !i.accepted && <span className={s.newB}>Nouveau</span>}
                  {i.accepted && <span className={s.okB}><CheckCircle2 size={11} /> Accepté</span>}
                </div>
                {i.accepted ? <span className={s.reason} title={i.reason}>{i.reason}</span>
                  : <button type="button" className={s.link} onClick={() => onAccept(i, f)}>Accepter le risque</button>}
              </li>
            ))}
          </ul>
          {items.length > 8 && <button type="button" className={s.more} onClick={() => setAll(!all)}>{all ? 'Réduire la liste' : `Afficher les ${items.length} éléments`}</button>}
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
  const cats = useMemo(() => {
    const o = {}
    for (const f of sc?.findings || []) { const n = f.items.filter((i) => !i.accepted).length; if (n) o[f.category] = (o[f.category] || 0) + n }
    return Object.entries(o).sort((a, b) => b[1] - a[1])
  }, [sc])
  const stale = sc && Date.now() - new Date(sc.runAt).getTime() > 36 * 3600 * 1000
  const v = sc ? verdict(sc.score, sc.counts.critical) : null
  const delta = sc?.previousScore != null ? sc.score - sc.previousScore : null
  const visible = list.filter((f) => f.items.some((i) => showAccepted || !i.accepted))

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <div>
              <h1 className={s.h1}>Sécurité et cohérence</h1>
              <p className={s.sub}>
                <Clock size={13} /> {sc ? <>Dernière analyse {ago(sc.runAt)} ({sc.trigger === 'CRON' ? 'automatique' : 'manuelle'}) · prochaine automatique à 06:00 UTC</> : 'Aucune analyse enregistrée'}
              </p>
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
          : !sc ? <div className={s.empty}><ShieldCheck size={36} /><p>Aucune analyse pour l'instant.</p><Button variant="primary" icon={Play} isLoading={scan.isPending} onClick={() => scan.mutate()}>Lancer la première analyse</Button></div>
          : (<>
            {stale && <div className={`${s.banner} ${s.bWarn}`}><AlertTriangle size={16} /><span>La dernière analyse date de plus de 36 h : l'analyse quotidienne ne semble plus s'exécuter. Lancez-en une et vérifiez la tâche <code>security-scan-daily</code>.</span></div>}
            {fresh.length > 0 && (
              <div className={`${s.banner} ${s.bNew}`}><BellRing size={16} />
                <span><b>{fresh.length} nouvelle{fresh.length > 1 ? 's' : ''} détection{fresh.length > 1 ? 's' : ''}</b> depuis l'analyse précédente : <code>{fresh.slice(0, 3).map((x) => x.i.name).join(', ')}</code>{fresh.length > 3 ? ` et ${fresh.length - 3} autre${fresh.length - 3 > 1 ? 's' : ''}` : ''}</span>
              </div>)}

            <section className={`${s.hero} ${s['h_' + v.cls]}`}>
              <Gauge value={sc.score} cls={v.cls} />
              <div className={s.heroMid}>
                <div className={s.verdict}><v.Icon size={20} /><h2>{v.t}</h2></div>
                <p>{v.d}</p>
                {delta != null && <span className={`${s.delta} ${delta > 0 ? s.up : delta < 0 ? s.down : ''}`}>{delta === 0 ? 'Stable' : `${delta > 0 ? '+' : ''}${delta} pts`} depuis l'analyse précédente</span>}
                <div className={s.sevRow}>
                  {Object.entries(SEV).map(([k, x]) => (
                    <button key={k} type="button" className={`${s.sevPill} ${s['p_' + x.cls]} ${sev === k ? s.pillOn : ''}`} onClick={() => setSev(sev === k ? 'all' : k)} title={`Filtrer : ${x.plural}`}>
                      <b>{sc.counts[k]}</b><span>{x.plural}</span>
                    </button>))}
                </div>
              </div>
              <div className={s.heroTrend}>
                <span className={s.lbl}>Évolution · {data.history.length} analyse{data.history.length > 1 ? 's' : ''}</span>
                <Trend history={data.history} />
              </div>
            </section>

            {cats.length > 0 && (
              <div className={s.cats}>
                {cats.map(([c, n]) => <span key={c} className={s.cat}>{c}<b>{n}</b></span>)}
              </div>)}

            <div className={s.listHead}>
              <h3>Constats {sev !== 'all' && <span className={s.filterTag}>{SEV[sev].plural}<button type="button" onClick={() => setSev('all')} aria-label="Retirer le filtre">×</button></span>}</h3>
              <label className={s.chk}><input type="checkbox" checked={showAccepted} onChange={(e) => setShowAccepted(e.target.checked)} /> Afficher les risques acceptés</label>
            </div>
            {visible.length === 0
              ? <div className={s.clear}><ShieldCheck size={32} /><b>Aucune vulnérabilité à afficher</b><span>Rien à signaler pour ce filtre.</span></div>
              : <div className={s.list}>{visible.map((f, idx) => <Finding key={f.id} f={f} showAccepted={showAccepted} defaultOpen={idx === 0 && (f.severity === 'critical' || f.severity === 'high')} onAccept={(i, ff) => { setAsk({ fp: i.fp, name: i.name, title: ff.title }); setReason('') }} />)}</div>}

            {data.exceptions.length > 0 && (
              <section className={s.exc}>
                <div className={s.listHead}><h3>Risques acceptés <span className={s.cnt}>{data.exceptions.length}</span></h3><span className={s.muted}>Justifiés et tracés</span></div>
                <ul className={s.items}>
                  {data.exceptions.map((e) => (
                    <li key={e.fingerprint}>
                      <div className={s.itemMain}><code>{e.fingerprint.replace('|', ' · ')}</code><span className={s.note}>{e.by || '—'} · {formatDate(e.at)}</span></div>
                      <span className={s.reason} title={e.reason}>{e.reason}</span>
                      <button type="button" className={s.link} onClick={() => exc.mutate({ fingerprint: e.fingerprint, remove: true })}><Undo2 size={12} /> Rétablir</button>
                    </li>))}
                </ul>
              </section>)}
          </>)}
      </div>

      <Modal isOpen={!!ask} onClose={() => setAsk(null)} title="Accepter ce risque ?" size="md"
        footer={<><Button variant="outline" onClick={() => setAsk(null)}>Annuler</Button>
          <Button variant="primary" isLoading={exc.isPending} disabled={reason.trim().length < 10}
            onClick={() => exc.mutate({ fingerprint: ask.fp, reason }, { onSuccess: () => setAsk(null) })}>Accepter le risque</Button></>}>
        {ask && (<>
          <p><b>{ask.name}</b><br /><span className={s.muted}>{ask.title}</span></p>
          <p className={s.muted}>Le constat sera masqué et exclu du score. La justification est conservée avec votre nom et la date, et peut être rétablie à tout moment.</p>
          <textarea className={s.ta} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pourquoi ce risque est acceptable (10 caractères minimum)" autoFocus />
        </>)}
      </Modal>
    </div>
  )
}
