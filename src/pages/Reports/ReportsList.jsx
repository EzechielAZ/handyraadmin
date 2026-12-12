import React, { useMemo } from 'react'
import { Flag, Eye, Copy, Paperclip, AlertTriangle, Link2 } from 'lucide-react'
import { Badge, Table, Spinner, EmptyState, ActionsMenu, Button } from '../../components/ui'
import { formatDateTime } from '../../utils/formatters'
import { useReportsList } from '../../hooks/useReportsAdmin'
import { STATUS_ORDER, REASON, REASON_COLOR, ATTENTION_SHORT, ROLE, statusBadge, shortId, hoursLabel, num } from './reportsConfig'
import m from '../Missions/Missions.module.css'
import styles from './Reports.module.css'

const stop = (e) => e.stopPropagation()

const StatusChips = ({ facets, active, onPick }) => {
  const total = Object.values(facets).reduce((s, n) => s + num(n), 0)
  const items = STATUS_ORDER.filter((s) => num(facets[s]) > 0 || active === s)
  return (
    <div className={m.chips} role="group" aria-label="Filtrer par statut">
      <button type="button" className={`${m.chip} ${!active ? m.chipActive : ''}`} onClick={() => onPick(null)} aria-pressed={!active}>Tous <b>{total}</b></button>
      {items.map((s) => (
        <button key={s} type="button" className={`${m.chip} ${active === s ? m.chipActive : ''}`} onClick={() => onPick(active === s ? null : s)} aria-pressed={active === s}>
          {statusBadge(s).label} <b>{num(facets[s])}</b>
        </button>
      ))}
    </div>
  )
}

const Who = ({ name, role }) => (
  <div className={m.txCell}><span className={m.senderCell}>{name || 'Inconnu'}</span>{role && <span className={m.muted}>{ROLE[String(role).toUpperCase()] || role}</span>}</div>
)

const ReportsList = ({ filters, setFilters, onOpen, onCopy, onClear, hasFilters }) => {
  const list = useReportsList(filters)
  const rows = list.data?.items || []
  const total = list.data?.total || 0

  const columns = useMemo(() => [
    { id: 'ref', header: 'Réf.', sortable: false, accessor: (r) => r, cell: ({ value: r }) => (
      <div className={m.txCell}>
        <span className={m.txRef}>#RPT-{shortId(r.id_report)}</span>
        {r.attention_reason && <span className={m.attnTag} title={ATTENTION_SHORT[r.attention_reason]}><AlertTriangle size={10} />{ATTENTION_SHORT[r.attention_reason]}</span>}
      </div>) },
    { id: 'reason_type', header: 'Motif', sortable: true, accessor: (r) => r, cell: ({ value: r }) => (
      <div className={m.txCell}>
        <Badge variant={REASON_COLOR[r.reason_type] || 'secondary'} size="sm">{REASON[r.reason_type] || 'Non précisé'}</Badge>
        <span className={styles.excerpt} title={r.description}>{r.description}</span>
      </div>) },
    { id: 'reporter_name', header: 'Signalé par', sortable: true, accessor: (r) => r, cell: ({ value: r }) => <Who name={r.reporter_name} role={r.reporter_role} /> },
    { id: 'reported_name', header: 'Personne signalée', sortable: true, accessor: (r) => r, cell: ({ value: r }) => (
      <div className={m.txCell}><Who name={r.reported_name} role={r.reported_role} />{num(r.reported_other_reports) > 0 && <span className={m.warnText}>+{r.reported_other_reports} autre(s)</span>}</div>) },
    { id: 'category_name', header: 'Mission', sortable: true, accessor: (r) => r, cell: ({ value: r }) => r.has_mission
      ? <div className={m.txCell}><span className={m.secondary}><Link2 size={11} /> #{shortId(r.mission_id)}</span>{r.category_name && <span className={m.muted}>{r.category_name}</span>}</div>
      : <span className={m.muted}>Aucune</span> },
    { id: 'status', header: 'Statut', sortable: true, accessor: (r) => r, cell: ({ value: r }) => {
      const s = statusBadge(r.status)
      return <div className={m.txCell}><Badge variant={s.color} size="sm" dot>{s.label}</Badge>{!r.is_closed && <span className={m.muted}>depuis {hoursLabel(r.age_hours)}</span>}</div>
    } },
    { id: 'evidence', header: 'Preuve', sortable: false, accessor: (r) => r, cell: ({ value: r }) => r.has_evidence ? <span className={m.secondary}><Paperclip size={12} /> Oui</span> : <span className={m.muted}>—</span> },
    { id: 'created_at', header: 'Déposé le', sortable: true, accessor: (r) => r, cell: ({ value: r }) => <span className={m.secondary}>{formatDateTime(r.created_at)}</span> },
    { id: 'actions', header: '', width: '50px', sortable: false, accessor: (r) => r, cell: ({ value: r }) => (
      <span className={m.stopZone} onClick={stop}><ActionsMenu items={[
        { label: 'Ouvrir la fiche', icon: Eye, onClick: () => onOpen(r) },
        { label: "Copier l'identifiant", icon: Copy, onClick: () => onCopy(r.id_report) },
      ]} /></span>) },
  ], [onOpen, onCopy])

  if (list.isLoading) return <div className={m.loading}><Spinner size="lg" /><span className={m.loadingText}>Chargement des signalements…</span></div>
  if (list.isError) return (
    <div className={m.errorBox}><strong>Erreur :</strong> {list.error?.message || 'Impossible de charger les signalements'}
      <div><Button variant="outline" size="sm" onClick={() => list.refetch()}>Réessayer</Button></div></div>
  )
  return (
    <>
      <StatusChips facets={list.data.facets.status || {}} active={filters.status || null} onPick={(v) => setFilters({ status: v, page: 1 })} />
      {rows.length === 0 ? (
        <EmptyState icon={Flag} title="Aucun signalement" description={hasFilters ? 'Aucun signalement ne correspond à vos critères.' : 'Aucun signalement enregistré pour le moment.'}
          action={hasFilters ? { label: 'Réinitialiser', onClick: onClear } : undefined} />
      ) : (
        <div className={list.isPlaceholderData ? m.dim : undefined}>
          <Table columns={columns} data={rows} rowKey="id_report" loading={list.isFetching} sortable onRowClick={onOpen}
            onSort={(field, dir) => setFilters({ sortBy: field, sortDir: dir, page: 1 })}
            pagination={{ currentPage: filters.page, totalPages: Math.max(1, Math.ceil(total / filters.pageSize)), pageSize: filters.pageSize, total, onPageChange: (page) => setFilters({ page }) }} />
        </div>
      )}
    </>
  )
}

export default ReportsList
