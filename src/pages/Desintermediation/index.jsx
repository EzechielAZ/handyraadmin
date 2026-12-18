import { useState } from 'react'
import { ShieldAlert, AlertTriangle, CheckCircle2, XCircle, Users } from 'lucide-react'
import { Badge, Button, Input, Modal, Select, Table } from '../../components/ui'
import { Kpi } from '../Missions/missionsShared'
import { useDebounce } from '../../hooks/useDebounce'
import { useDesinterList, useDesinterOverview, useDesinterReview, DESINTER_TYPES } from '../../hooks/useDesintermediation'
import { formatDateTime, formatNumber } from '../../utils/formatters'
import m from '../Missions/Missions.module.css'
import s from './Desintermediation.module.css'

const PAGE_SIZE = 25
const SEVERITY = { CRITICAL: ['Critique', 'danger'], HIGH: ['Haute', 'danger'], MEDIUM: ['Moyenne', 'warning'], LOW: ['Faible', 'secondary'] }
const STATUS = { PENDING: ['À traiter', 'warning'], CONFIRMED: ['Confirmée', 'danger'], DISMISSED: ['Écartée', 'secondary'] }
const ROLE = { CLIENT: 'Client', ARTISAN: 'Artisan' }
const SOURCE = { CHAT_MESSAGE: 'Chat', MISSION: 'Mission', QUOTE: 'Devis', QUOTE_LINE: 'Ligne de devis', PROFILE_BIO: 'Bio artisan', REVIEW: 'Avis', BEHAVIOUR: 'Comportement' }

const STATUS_OPTS = [{ value: '', label: 'Tous les statuts' }, ...Object.entries(STATUS).map(([value, [label]]) => ({ value, label }))]
const SEVERITY_OPTS = [{ value: '', label: 'Toutes sévérités' }, ...Object.entries(SEVERITY).map(([value, [label]]) => ({ value, label }))]
const TYPE_OPTS = [{ value: '', label: 'Tous les types' }, ...Object.entries(DESINTER_TYPES).map(([value, label]) => ({ value, label }))]

const Person = ({ p }) => (p ? <span>{p.full_name || '—'}{p.role ? <span className={s.muted}> · {ROLE[p.role] || p.role}</span> : null}</span> : <span className={s.muted}>—</span>)

const Desintermediation = () => {
  const [status, setStatus] = useState('PENDING')
  const [severity, setSeverity] = useState('')
  const [type, setType] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const [notes, setNotes] = useState('')
  const debounced = useDebounce(search, 350)

  const overview = useDesinterOverview(30)
  const list = useDesinterList({ status, severity, type, search: debounced, page, pageSize: PAGE_SIZE })
  const review = useDesinterReview()

  const k = overview.data?.kpis
  const items = list.data?.items || []
  const total = list.data?.total || 0

  const reset = (fn) => (v) => { fn(v); setPage(1) }
  const openAlert = (a) => { setOpen(a); setNotes(a.admin_notes || '') }
  const act = (st) => review.mutate({ id: open.id_alert, status: st, notes }, { onSuccess: () => setOpen(null) })

  const columns = [
    { id: 'created_at', header: 'Date', cell: ({ row }) => formatDateTime(row.created_at), width: 150 },
    { id: 'severity', header: 'Sévérité', cell: ({ row }) => { const [l, v] = SEVERITY[row.severity] || [row.severity, 'secondary']; return <Badge variant={v} size="sm">{l}</Badge> }, width: 100 },
    { id: 'type', header: 'Détection', cell: ({ row }) => DESINTER_TYPES[row.type] || row.type },
    { id: 'source', header: 'Source', cell: ({ row }) => SOURCE[row.source_type] || row.source_type, width: 120 },
    { id: 'user', header: 'Utilisateur', cell: ({ row }) => <Person p={row.user} /> },
    { id: 'counterparty', header: 'Interlocuteur', cell: ({ row }) => <Person p={row.counterparty} /> },
    { id: 'status', header: 'Statut', cell: ({ row }) => { const [l, v] = STATUS[row.status] || [row.status, 'secondary']; return <Badge variant={v} size="sm" dot>{l}</Badge> }, width: 110 },
  ]

  return (
    <div className={m.page}>
      <div className={s.wrap}>
        <header className={s.head}>
          <div>
            <h1 className={s.title}>Désintermédiation</h1>
            <p className={s.sub}>Messages et comportements qui suggèrent un échange en dehors de Handyra.</p>
          </div>
        </header>

        <div className={m.stats}>
          <Kpi icon={ShieldAlert} tone="warning" label="À traiter" value={k ? formatNumber(k.pending) : '—'} sub="Toutes périodes" />
          <Kpi icon={AlertTriangle} tone="danger" label="Sévérité haute à traiter" value={k ? formatNumber(k.pending_high) : '—'} sub="E-mail immédiat envoyé à l'équipe" />
          <Kpi icon={Users} label="Utilisateurs signalés" value={k ? formatNumber(k.users_flagged) : '—'} sub={k ? `${formatNumber(k.period)} alertes sur 30 j` : '30 derniers jours'} />
          <Kpi icon={CheckCircle2} tone="success" label="Confirmées / écartées" value={k ? `${formatNumber(k.confirmed)} / ${formatNumber(k.dismissed)}` : '—'} sub="30 derniers jours" />
        </div>

        <div className={s.filters}>
          <Input placeholder="Rechercher un nom ou un message…" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
          <Select options={STATUS_OPTS} value={status} onChange={reset(setStatus)} />
          <Select options={SEVERITY_OPTS} value={severity} onChange={reset(setSeverity)} />
          <Select options={TYPE_OPTS} value={type} onChange={reset(setType)} />
        </div>

        {list.isError ? (
          <div className={s.err}>{list.error?.message || 'Chargement impossible'} <Button size="sm" variant="secondary" onClick={() => list.refetch()}>Réessayer</Button></div>
        ) : (
          <Table
            columns={columns}
            data={items}
            loading={list.isLoading}
            rowKey="id_alert"
            onRowClick={openAlert}
            emptyMessage="Aucune alerte pour ces filtres"
            pagination={{ currentPage: page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE), onPageChange: setPage }}
          />
        )}
      </div>

      <Modal
        isOpen={!!open}
        onClose={() => setOpen(null)}
        title={open ? (DESINTER_TYPES[open.type] || open.type) : ''}
        size="lg"
        footer={open && (
          <div className={s.actions}>
            <Button variant="secondary" onClick={() => act('DISMISSED')} loading={review.isPending}><XCircle size={14} /> Écarter</Button>
            <Button onClick={() => act('CONFIRMED')} loading={review.isPending}><CheckCircle2 size={14} /> Confirmer</Button>
            {open.status !== 'PENDING' && <Button variant="ghost" onClick={() => act('PENDING')} loading={review.isPending}>Remettre à traiter</Button>}
          </div>
        )}
      >
        {open && (
          <div className={s.detail}>
            <div className={s.row}><span>Utilisateur</span><Person p={open.user} />{open.user?.phone ? <span className={s.muted}> · {open.user.phone}</span> : null}</div>
            <div className={s.row}><span>Interlocuteur</span><Person p={open.counterparty} /></div>
            <div className={s.row}><span>Détecté le</span>{formatDateTime(open.created_at)}</div>
            {open.details?.rules?.length ? <div className={s.row}><span>Règles</span>{open.details.rules.join(', ')}</div> : null}
            {open.type === 'NO_MISSION_AFTER_CONTACT' ? (
              <div className={s.row}><span>Constat</span>{open.excerpt} · depuis {open.details?.days_without_mission ?? '?'} jour(s)</div>
            ) : open.message || open.source_type === 'CHAT_MESSAGE' ? (
              <div className={s.msg}>
                <span className={s.msgLabel}>Message{open.message?.sent_at ? ` du ${formatDateTime(open.message.sent_at)}` : ''}</span>
                <p>{open.message?.content || '(message supprimé)'}</p>
              </div>
            ) : (
              <div className={s.msg}>
                <span className={s.msgLabel}>{SOURCE[open.source_type] || 'Texte'} analysé</span>
                <p>{open.snapshot || '—'}</p>
              </div>
            )}
            <label className={s.notesLabel} htmlFor="desinter-notes">Notes internes</label>
            <textarea id="desinter-notes" className={s.notes} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contexte, décision, suite donnée…" />
          </div>
        )}
      </Modal>
    </div>
  )
}

export default Desintermediation
