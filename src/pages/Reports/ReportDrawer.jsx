import React, { useEffect, useRef, useState } from 'react'
import { X, Copy, AlertTriangle, Paperclip, Play, CheckCircle, XCircle, Send, Phone, MessageSquare, ExternalLink } from 'lucide-react'
import { Badge, Button } from '../../components/ui'
import { formatDateTime, formatCurrency } from '../../utils/formatters'
import { useReportDetail, useReportActions } from '../../hooks/useReportsAdmin'
import { Row, Skeleton } from '../Missions/missionsShared'
import Timeline from '../Missions/Timeline'
import { REASON, REASON_COLOR, ATTENTION, ROLE, DISPUTE, statusBadge, shortId, hoursLabel, num } from './reportsConfig'
import m from '../Missions/Missions.module.css'
import styles from './Reports.module.css'

const dt = (v) => (v ? formatDateTime(v) : '—')
const TABS = [{ id: 'summary', label: 'Résumé' }, { id: 'parties', label: 'Parties' }, { id: 'mission', label: 'Mission' }, { id: 'comms', label: 'Échanges' }, { id: 'history', label: 'Historique' }]
const TARGET = {
  UNDER_INVESTIGATION: { label: 'Prendre en charge', icon: Play, variant: 'outline', needNote: false },
  RESOLVED: { label: 'Résoudre (fondé)', icon: CheckCircle, variant: 'primary', needNote: true },
  DISMISSED: { label: 'Rejeter', icon: XCircle, variant: 'danger', needNote: true },
}

const Section = ({ q, children }) => {
  if (q.isLoading) return <Skeleton lines={6} />
  if (q.isError) return <div className={m.inlineError}><span>{q.error?.message || 'Indisponible'}</span><button type="button" onClick={() => q.refetch()}>Réessayer</button></div>
  return q.data ? children(q.data) : null
}

const Party = ({ title, p }) => {
  if (!p) return <div className={m.okState}>{title} : compte introuvable.</div>
  const r = p.reports || {}
  const a = p.artisan
  return (
    <div className={styles.party}>
      <div className={styles.partyHead}>
        <div><span className={m.panelLabel}>{title}</span><b>{p.full_name || 'Inconnu'}</b>
          <span className={m.muted}>{ROLE[p.role] || p.role} · {p.status}{p.is_verified ? ' · vérifié' : ''}</span></div>
      </div>
      {p.status === 'BANNED' && p.ban_reason && <p className={m.modalWarn}><AlertTriangle size={14} /><span>Banni : {p.ban_reason}</span></p>}
      <ul className={m.rows}>
        {p.phone_number && <Row label="Téléphone" value={p.phone_number} />}{p.email && <Row label="E-mail" value={p.email} />}
        <Row label="Inscrit le" value={dt(p.created_at)} /><Row label="Dernière activité" value={dt(p.last_active_at)} />
        <Row label="Missions" value={`${num(p.missions?.total)} · ${num(p.missions?.completed)} terminées · ${num(p.missions?.cancelled)} annulées`} />
        <Row label="Signalements faits" value={`${num(r.made)} (${num(r.made_upheld)} fondés, ${num(r.made_dismissed)} rejetés)`} />
        <Row label="Signalements reçus" value={`${num(r.received)} (${num(r.received_upheld)} fondés, ${num(r.received_dismissed)} rejetés)`} tone={num(r.received_upheld) > 0 ? 'warn' : undefined} />
        {num(r.received_open) > 0 && <Row label="Autres dossiers ouverts" value={r.received_open} tone="warn" />}
        {a && <>
          <Row label="Note moyenne" value={a.profile?.average_rating != null ? `${a.profile.average_rating} / 5` : '—'} />
          <Row label="KYC" value={a.profile?.kyc_status || '—'} />
          {a.perf && <Row label="Taux de réussite · ponctualité" value={`${a.perf.completion_rate ?? '—'} % · ${a.perf.on_time_rate ?? '—'} %`} />}
          <Row label="Litiges" value={`${num(a.disputes?.total)} (${num(a.disputes?.pending)} en attente, ${num(a.disputes?.confirmed)} confirmés)`} tone={num(a.disputes?.confirmed) > 0 ? 'warn' : undefined} />
          {a.dispute_rate != null && <Row label="Taux de litige" value={`${a.dispute_rate} %`} />}
        </>}
      </ul>
      {a?.active_suspension && <p className={m.modalWarn}><AlertTriangle size={14} /><span>Suspension active : {a.active_suspension.type}{a.active_suspension.until ? ` jusqu'au ${dt(a.active_suspension.until)}` : ''}</span></p>}
    </div>
  )
}

const ReportDrawer = ({ seed, onClose, onCopy }) => {
  const ref = useRef(null)
  const [tab, setTab] = useState('summary')
  const [pending, setPending] = useState(null)   // statut cible en cours de saisie
  const [note, setNote] = useState('')
  const [notify, setNotify] = useState(true)
  const [free, setFree] = useState('')
  const id = seed.id_report
  const core = useReportDetail(id, 'core')
  const timeline = useReportDetail(id, 'timeline', { enabled: tab === 'summary' })
  const parties = useReportDetail(id, 'parties', { enabled: tab === 'parties' })
  const mission = useReportDetail(id, 'mission', { enabled: tab === 'mission' })
  const comms = useReportDetail(id, 'comms', { enabled: tab === 'comms' })
  const history = useReportDetail(id, 'history', { enabled: tab === 'history' })
  const { setStatus, addNote } = useReportActions()

  const row = { ...seed, ...(core.data?.report || {}) }
  const transitions = core.data?.transitions || []
  const s = statusBadge(row.status)

  useEffect(() => {
    const prev = document.activeElement
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const po = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = po; prev?.focus?.() }
  }, [onClose])

  const submit = () => setStatus.mutate({ id, status: pending, note, notify }, { onSuccess: () => { setPending(null); setNote('') } })
  const target = pending ? TARGET[pending] : null
  const noteOk = !target?.needNote || note.trim().length >= 10

  return (
    <div className={m.overlay} onClick={onClose}>
      <aside ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Fiche du signalement" className={`${m.drawer} ${styles.drawerWide}`} onClick={(e) => e.stopPropagation()}>
        <div className={m.drawerHead}>
          <div><span className={m.drawerTitle}>{REASON[row.reason_type] || 'Signalement'} · {row.reporter_name || 'Inconnu'} → {row.reported_name || 'Inconnu'}</span><span className={m.txRef}>#RPT-{shortId(id)}</span></div>
          <button type="button" className={m.iconBtn} onClick={onClose} aria-label="Fermer"><X size={16} /></button>
        </div>

        <div className={styles.drawerBadges}>
          <Badge variant={s.color} size="sm" dot>{s.label}</Badge>
          <Badge variant={REASON_COLOR[row.reason_type] || 'secondary'} size="sm">{REASON[row.reason_type] || 'Non précisé'}</Badge>
          {!row.is_closed && <span className={m.muted}>ouvert depuis {hoursLabel(row.age_hours)}</span>}
        </div>

        {row.attention_reason && <p className={m.modalWarn}><AlertTriangle size={14} /><span>{ATTENTION[row.attention_reason] || row.attention_reason}</span></p>}
        {core.data?.dispute_mismatch && <p className={m.modalWarn}><AlertTriangle size={14} /><span>L'artisan de la mission n'est pas la personne signalée : vérifiez avant de sanctionner.</span></p>}

        {transitions.length > 0 && !pending && (
          <div className={m.drawerActions}>
            {transitions.map((t) => { const T = TARGET[t]; return <Button key={t} size="sm" variant={T.variant} icon={T.icon} onClick={() => setPending(t)}>{T.label}</Button> })}
            <Button size="sm" variant="outline" icon={Copy} onClick={() => onCopy(id)}>Copier l'ID</Button>
          </div>
        )}
        {pending && (
          <div className={styles.decision}>
            <span className={m.panelLabel}>{target.label}</span>
            <textarea className={styles.textarea} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder={target.needNote ? 'Décision motivée (10 caractères minimum). Conservée dans le journal.' : 'Note interne (facultative)'} />
            <label className={styles.check}><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Informer le signalant dans l'application</label>
            <div className={m.drawerActions}>
              <Button size="sm" variant={target.variant === 'outline' ? 'primary' : target.variant} onClick={submit} isLoading={setStatus.isPending} disabled={!noteOk}>Confirmer</Button>
              <Button size="sm" variant="outline" onClick={() => { setPending(null); setNote('') }}>Retour</Button>
            </div>
          </div>
        )}

        <nav className={styles.dTabs} role="tablist">
          {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`${styles.dTab} ${tab === t.id ? styles.dTabOn : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </nav>

        {tab === 'summary' && (
          <>
            <div className={styles.quote}>{row.description || 'Aucune description.'}</div>
            <ul className={m.rows}>
              <Row label="Déposé le" value={dt(row.created_at)} />
              <Row label="Signalant" value={`${row.reporter_name || 'Inconnu'} · ${ROLE[String(row.reporter_role).toUpperCase()] || row.reporter_role || '—'}`} />
              <Row label="Signalé" value={`${row.reported_name || 'Inconnu'} · ${ROLE[String(row.reported_role).toUpperCase()] || row.reported_role || '—'}`} />
              {row.category_name && <Row label="Catégorie" value={row.category_name} />}
              {row.resolution_hours != null && <Row label="Délai de résolution" value={hoursLabel(row.resolution_hours)} />}
              {core.data?.dispute && <Row label="Litige artisan" value={`${DISPUTE[core.data.dispute.arbitration_status] || core.data.dispute.arbitration_status} · poids ${core.data.dispute.dispute_weight}`} tone="warn" />}
              {core.data?.mission && <Row label="Mission" value={`${core.data.mission.title || core.data.mission.category_name || 'Mission'} · ${formatCurrency(num(core.data.mission.amount))}`} />}
            </ul>
            {row.evidence_url && <a className={styles.evidence} href={row.evidence_url} target="_blank" rel="noopener noreferrer"><Paperclip size={14} /> Voir la pièce jointe <ExternalLink size={12} /></a>}
            {row.admin_note && <div className={styles.adminNote}><span className={m.panelLabel}>Dernière décision / note</span><p>{row.admin_note}</p></div>}

            <div className={m.drawerSection}>
              <span className={m.panelLabel}>Note interne</span>
              <textarea className={styles.textarea} rows={2} maxLength={2000} value={free} onChange={(e) => setFree(e.target.value)} placeholder="Ajouter une note visible par l'équipe uniquement" />
              <div><Button size="sm" variant="outline" icon={Send} disabled={free.trim().length < 2} isLoading={addNote.isPending}
                onClick={() => addNote.mutate({ id, note: free }, { onSuccess: () => setFree('') })}>Ajouter</Button></div>
            </div>
            <div className={m.drawerSection}>
              <span className={m.panelLabel}>Chronologie</span>
              <Section q={timeline}>{(d) => <Timeline events={d} compact />}</Section>
            </div>
          </>
        )}

        {tab === 'parties' && <Section q={parties}>{(d) => <><Party title="Signalant" p={d.reporter} /><Party title="Personne signalée" p={d.reported} /></>}</Section>}

        {tab === 'mission' && <Section q={mission}>{(d) => !d.mission ? <div className={m.okState}>Ce signalement n'est lié à aucune mission.</div> : (
          <>
            <ul className={m.rows}>
              <Row label="Mission" value={d.mission.title || d.mission.category_name || '—'} /><Row label="Statut" value={d.mission.status} />
              <Row label="Client" value={d.mission.client_name || '—'} /><Row label="Artisan" value={d.mission.artisan_name || '—'} />
              <Row label="Montant" value={formatCurrency(num(d.mission.amount))} />
              {d.mission.cancellation_reason && <Row label="Motif d'annulation" value={d.mission.cancellation_reason} />}
            </ul>
            {d.photos?.length > 0 && <div className={styles.photos}>{d.photos.map((p) => <a key={p.id_photo} href={p.url} target="_blank" rel="noopener noreferrer" title={`${p.type} · ${p.taken_by || ''}`}><img src={p.thumbnail_url || p.url} alt={p.type} loading="lazy" /></a>)}</div>}
            {d.reviews?.length > 0 && <div className={m.drawerSection}><span className={m.panelLabel}>Avis</span>{d.reviews.map((r, i) => <p key={i} className={styles.review}><b>{r.role} · {r.rating ?? '—'}/5</b> {r.comment}</p>)}</div>}
            {d.other_reports?.length > 0 && <div className={m.drawerSection}><span className={m.panelLabel}>Autres signalements sur cette mission</span>
              <ul className={m.rows}>{d.other_reports.map((o) => <Row key={o.id_report} label={`${REASON[o.reason_type] || '—'} · ${o.reporter_name} → ${o.reported_name}`} value={statusBadge(o.status).label} />)}</ul></div>}
          </>
        )}</Section>}

        {tab === 'comms' && <Section q={comms}>{(d) => (
          <>
            <span className={m.muted}>Messages échangés entre les deux parties autour de la mission et du signalement.</span>
            {d.messages?.length ? <ul className={styles.chat}>{d.messages.map((x) => (
              <li key={x.id_message} className={x.from_reporter ? styles.mine : ''}>
                <span className={styles.chatMeta}><MessageSquare size={11} /> {x.sender_name || 'Inconnu'} · {dt(x.sent_at)}{x.direct ? ' · mission' : ''}</span>
                <p>{x.is_deleted ? <i>Message supprimé</i> : x.content || (x.media_url ? <a href={x.media_url} target="_blank" rel="noopener noreferrer">Pièce jointe</a> : x.event || '—')}</p>
              </li>))}</ul> : <div className={m.okState}>Aucun message trouvé.</div>}
            {d.calls?.length > 0 && <div className={m.drawerSection}><span className={m.panelLabel}>Appels</span>
              <ul className={m.rows}>{d.calls.map((c) => <Row key={c.id_call} label={<><Phone size={11} /> {c.caller_name} → {c.receiver_name}</>} value={`${dt(c.start_time)} · ${c.duration_seconds ? `${Math.round(c.duration_seconds / 60)} min` : c.status}`} />)}</ul></div>}
          </>
        )}</Section>}

        {tab === 'history' && <Section q={history}>{(d) => d.length === 0 ? <div className={m.okState}>Aucun autre signalement lié à ces personnes ou à cette mission.</div> : (
          <ul className={m.rows}>{d.map((o) => <Row key={o.id_report} label={`${REASON[o.reason_type] || '—'} · ${o.reporter_name} → ${o.reported_name} · ${dt(o.created_at)}`} value={statusBadge(o.status).label} />)}</ul>
        )}</Section>}
      </aside>
    </div>
  )
}

export default ReportDrawer
