import React, { useState, useEffect, useCallback, Suspense, lazy } from 'react'
import { useQueryClient, useIsFetching } from '@tanstack/react-query'
import { Button, Input, Select, Spinner } from '../../components/ui'
import { Search, Download, RefreshCw, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useDebounce } from '../../hooks/useDebounce'
import { useFilterStore } from '../../store/filterStore'
import { fetchReportsForExport, useReportsSection } from '../../hooks/useReportsAdmin'
import { formatDateTime } from '../../utils/formatters'
import { PERIOD_OPTIONS, relativeTime } from '../Missions/missionsConfig'
import { TABS, ATTENTION_OPTIONS, REASON_OPTIONS, REASON, ROLE, statusBadge } from './reportsConfig'
import m from '../Missions/Missions.module.css'
import { useCanExport } from '../../hooks/useCanExport'

const ReportsOverview = lazy(() => import('./ReportsOverview'))
const ReportsAnalytics = lazy(() => import('./ReportsAnalytics'))
const ReportsList = lazy(() => import('./ReportsList'))
const ReportDrawer = lazy(() => import('./ReportDrawer'))

const Fallback = () => <div className={m.loading}><Spinner size="lg" /></div>
const TAB_KEY = 'reports:tab'
const readTab = () => { try { const t = sessionStorage.getItem(TAB_KEY); return TABS.some((x) => x.id === t) ? t : 'overview' } catch { return 'overview' } }
const INIT = { search: '', status: null, reason: null, attention: null, evidence: false, sortBy: 'created_at', sortDir: 'desc', page: 1, pageSize: 20 }

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`

const Reports = () => {
  const canExport = useCanExport()
  const qc = useQueryClient()
  const fetching = useIsFetching({ queryKey: ['reports-admin'] })
  const { dateRange, setDateRange, activateScope } = useFilterStore()
  const [tab, setTab] = useState(readTab)
  const [visited, setVisited] = useState(() => new Set([readTab()]))
  const [filters, setF] = useState(INIT)
  const [searchInput, setSearchInput] = useState('')
  const [open, setOpen] = useState(null)
  const [exporting, setExporting] = useState(false)
  const search = useDebounce(searchInput, 350)
  const kpis = useReportsSection('kpis', { enabled: tab === 'overview' })

  useEffect(() => { activateScope('reports') }, [activateScope])
  useEffect(() => { setF((f) => (f.search === search ? f : { ...f, search, page: 1 })) }, [search])

  const setFilters = useCallback((patch) => setF((f) => ({ ...f, ...patch })), [])
  const selectTab = (id) => { setTab(id); setVisited((v) => new Set(v).add(id)); try { sessionStorage.setItem(TAB_KEY, id) } catch { /* ignore */ } }
  const clear = () => { setSearchInput(''); setF(INIT); setDateRange('all') }
  const hasFilters = !!(filters.search || filters.status || filters.reason || filters.attention || filters.evidence || dateRange)
  const periodValue = dateRange?.key ?? 'all'
  const refresh = () => qc.invalidateQueries({ queryKey: ['reports-admin'] })
  const copy = useCallback((id) => { navigator.clipboard?.writeText(id).then(() => toast.success('Identifiant copié'), () => toast.error('Copie impossible')) }, [])
  const pickAttention = (code) => { setF({ ...INIT, attention: code }); setSearchInput(''); selectTab('reports') }
  const onClose = useCallback(() => setOpen(null), [])

  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = await fetchReportsForExport(dateRange, filters)
      if (!rows.length) { toast('Aucun signalement à exporter'); return }
      const head = ['Réf.', 'Déposé le', 'Motif', 'Statut', 'Signalant', 'Rôle signalant', 'Personne signalée', 'Rôle signalé', 'Mission', 'Catégorie', 'Preuve', 'Description', 'Note admin']
      const lines = rows.map((r) => [`RPT-${String(r.id_report).slice(0, 8)}`, formatDateTime(r.created_at), REASON[r.reason_type] || '', statusBadge(r.status).label,
        r.reporter_name, ROLE[String(r.reporter_role).toUpperCase()] || r.reporter_role, r.reported_name, ROLE[String(r.reported_role).toUpperCase()] || r.reported_role,
        r.mission_id || '', r.category_name || '', r.has_evidence ? 'Oui' : 'Non', r.description, r.admin_note || ''].map(csvCell).join(';'))
      const blob = new Blob(['﻿' + [head.map(csvCell).join(';'), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob); a.download = `signalements_${new Date().toISOString().slice(0, 10)}.csv`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      toast.success(`${rows.length} signalement(s) exporté(s)`)
    } catch (e) { toast.error(e?.message || 'Export impossible') } finally { setExporting(false) }
  }

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={`${m.headRow} ${tab === 'reports' ? m.headRowRuled : ''}`}>
            <nav className={m.tabs} role="tablist" aria-label="Sections signalements">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
                  className={`${m.tab} ${tab === t.id ? m.tabActive : ''}`} onClick={() => selectTab(t.id)}>{t.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              <span className={m.updated} aria-live="polite">{kpis.dataUpdatedAt ? `Mis à jour ${relativeTime(kpis.dataUpdatedAt)}` : ''}</span>
              <div className={m.periodSelect}><Select size="md" options={PERIOD_OPTIONS} value={periodValue} onChange={(v) => setDateRange(v)} /></div>
              <Button variant="outline" size="md" icon={RefreshCw} onClick={refresh} isLoading={fetching > 0} aria-label="Rafraîchir" title="Rafraîchir" />
              {canExport && (<Button variant="outline" size="md" icon={Download} onClick={exportCsv} isLoading={exporting} title="Exporter les signalements filtrés (CSV)">Exporter</Button>)}
            </div>
          </div>
          {tab === 'reports' && (
            <div className={m.filterBar} role="search" style={{ gridTemplateColumns: 'minmax(200px, 1.6fr) repeat(2, minmax(150px, 1fr)) auto auto' }}>
              <Input size="md" icon={Search} placeholder="Nom, description, note, #RPT-…" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
              <Select size="md" options={REASON_OPTIONS} value={filters.reason || 'all'} onChange={(v) => setFilters({ reason: v === 'all' ? null : v, page: 1 })} />
              <Select size="md" options={ATTENTION_OPTIONS} value={filters.attention || 'all'} onChange={(v) => setFilters({ attention: v === 'all' ? null : v, page: 1 })} />
              <button type="button" className={m.clearBtn} aria-pressed={filters.evidence} onClick={() => setFilters({ evidence: !filters.evidence, page: 1 })}
                style={filters.evidence ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Avec preuve</button>
              <button type="button" className={m.clearBtn} onClick={clear} disabled={!hasFilters}><X size={11} /> Effacer</button>
            </div>
          )}
        </div>
      </header>

      <div className={m.content}>
        <Suspense fallback={<Fallback />}>
          {visited.has('overview') && <div hidden={tab !== 'overview'} className={m.tabPanel}><ReportsOverview onOpen={setOpen} onPick={pickAttention} /></div>}
          {visited.has('analytics') && <div hidden={tab !== 'analytics'} className={m.tabPanel}><ReportsAnalytics /></div>}
          {visited.has('reports') && <div hidden={tab !== 'reports'} className={m.tabPanel}>
            <ReportsList filters={filters} setFilters={setFilters} onOpen={setOpen} onCopy={copy} onClear={clear} hasFilters={hasFilters} /></div>}
        </Suspense>
      </div>

      {open && <Suspense fallback={null}><ReportDrawer key={open.id_report} seed={open} onClose={onClose} onCopy={copy} /></Suspense>}
    </div>
  )
}

export default Reports
