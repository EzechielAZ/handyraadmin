import React, { useState, useEffect, useCallback, useMemo, Suspense, lazy } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient, useIsFetching } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, RefreshCw, X, UserX, AlertTriangle, PanelRight } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button, Select, Spinner } from '../../components/ui'
import { useCategories, buildCategoryOptions } from '../../hooks/useCategories'
import { useCalendarWindow, usePrefetchWindow } from '../../hooks/useCalendar'
import { formatCurrency } from '../../utils/formatters'
import { STATUS_ORDER, statusBadge, num } from '../Missions/missionsConfig'
import { rangeFor, shift, titleFor, startOfDay } from './calendarUtils'
import m from '../Missions/Missions.module.css'
import styles from './Calendar.module.css'

const MonthView = lazy(() => import('./MonthView'))
const TimeGrid = lazy(() => import('./TimeGrid'))
const AgendaView = lazy(() => import('./AgendaView'))
const InsightsPanel = lazy(() => import('./InsightsPanel'))
const MissionDrawer = lazy(() => import('../Missions/MissionDrawer'))

const VIEWS = [{ id: 'month', label: 'Mois', key: 'm' }, { id: 'week', label: 'Semaine', key: 's' }, { id: 'day', label: 'Jour', key: 'j' }, { id: 'agenda', label: 'Agenda', key: 'a' }]
const KIND = [{ value: 'all', label: 'Toutes les missions' }, { value: 'SCHEDULED', label: 'Planifiées' }, { value: 'IMMEDIATE', label: 'Immédiates' }]
const STATUS_OPTS = [{ value: 'all', label: 'Tous les statuts' }, ...STATUS_ORDER.map((s) => ({ value: s, label: statusBadge(s).label }))]
const INIT = { kind: null, category: null, status: null, unassigned: false, attention: false }
const LS = 'calendar:view'
const readView = () => { try { const v = localStorage.getItem(LS); return VIEWS.some((x) => x.id === v) ? v : 'month' } catch { return 'month' } }
const Fallback = () => <div className={m.loading}><Spinner size="lg" /></div>

const Calendar = () => {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const prefetch = usePrefetchWindow()
  const fetching = useIsFetching({ queryKey: ['calendar-admin'] })
  const [view, setView] = useState(readView)
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [f, setF] = useState(INIT)
  const [open, setOpen] = useState(null)
  const [side, setSide] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth >= 1100))
  const { categories } = useCategories()
  const categoryOptions = useMemo(() => buildCategoryOptions(categories, 'Toutes catégories'), [categories])

  const { from, to } = useMemo(() => rangeFor(view, anchor), [view, anchor])
  const win = useCalendarWindow(from, to, f)
  const items = win.data?.items || []

  const go = useCallback((dir) => setAnchor((a) => shift(view, a, dir)), [view])
  const today = useCallback(() => setAnchor(startOfDay(new Date())), [])
  const pick = useCallback((v) => { setView(v); try { localStorage.setItem(LS, v) } catch { /* ignore */ } }, [])
  const toDay = useCallback((d) => { setAnchor(startOfDay(d)); pick('day') }, [pick])
  const hoverNav = (dir) => { const r = rangeFor(view, shift(view, anchor, dir)); prefetch(r.from, r.to, f) }

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey || open) return
      if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key.toLowerCase() === 't') today()
      else { const v = VIEWS.find((x) => x.key === e.key.toLowerCase()); if (v) pick(v.id) }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [go, today, pick, open])

  const onAlert = (code) => {
    if (code === 'UNASSIGNED_SOON') { setF({ ...INIT, unassigned: true, kind: 'SCHEDULED' }); setAnchor(startOfDay(new Date())); pick('agenda') }
    else if (code === 'LATE' || code === 'CONFLICT') { setF({ ...INIT, kind: 'SCHEDULED' }); setAnchor(startOfDay(new Date())); pick('week') }
    else { setF({ ...INIT, kind: 'SCHEDULED' }); setAnchor(startOfDay(new Date())); pick('day') }
  }
  const copy = useCallback((id) => { navigator.clipboard?.writeText(id).then(() => toast.success('Identifiant copié'), () => toast.error('Copie impossible')) }, [])
  const openPage = useCallback((row) => navigate(`/missions/${row.id_mission}`), [navigate])
  const close = useCallback(() => setOpen(null), [])
  const active = [f.kind, f.category, f.status, f.unassigned, f.attention].filter(Boolean).length

  const stats = useMemo(() => {
    const planned = items.filter((i) => i.mission_type === 'SCHEDULED').length
    const done = items.filter((i) => i.status === 'COMPLETED')
    return {
      total: items.length, planned, immediate: items.length - planned,
      noArtisan: items.filter((i) => !i.artisan_id && i.status === 'PENDING').length,
      cancelled: items.filter((i) => i.status === 'CANCELLED').length,
      done: done.length, revenue: done.reduce((s, i) => s + num(i.amount), 0),
    }
  }, [items])

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Affichage du calendrier">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" role="tab" aria-selected={view === v.id} tabIndex={view === v.id ? 0 : -1}
                  className={`${m.tab} ${view === v.id ? m.tabActive : ''}`} onClick={() => pick(v.id)} title={`Raccourci : ${v.key.toUpperCase()}`}>{v.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              <Button variant="outline" size="md" icon={RefreshCw} onClick={() => qc.invalidateQueries({ queryKey: ['calendar-admin'] })} isLoading={fetching > 0} aria-label="Rafraîchir" title="Rafraîchir" />
              <Button variant={side ? 'primary' : 'outline'} size="md" icon={PanelRight} onClick={() => setSide((s) => !s)} aria-pressed={side} title="Afficher / masquer les points d'attention">Attention</Button>
            </div>
          </div>
          <div className={m.filterBar} role="search" style={{ gridTemplateColumns: 'repeat(3, minmax(150px, 1fr)) auto auto auto' }}>
            <Select size="md" options={KIND} value={f.kind || 'all'} onChange={(v) => setF((x) => ({ ...x, kind: v === 'all' ? null : v }))} />
            <Select size="md" options={STATUS_OPTS} value={f.status || 'all'} onChange={(v) => setF((x) => ({ ...x, status: v === 'all' ? null : v }))} />
            <Select size="md" searchable options={categoryOptions} value={f.category || 'all'} onChange={(v) => setF((x) => ({ ...x, category: v === 'all' ? null : v }))} />
            <button type="button" className={`${m.clearBtn} ${f.unassigned ? styles.toggleOn : ''}`} aria-pressed={f.unassigned} onClick={() => setF((x) => ({ ...x, unassigned: !x.unassigned }))}><UserX size={11} /> Sans artisan</button>
            <button type="button" className={`${m.clearBtn} ${f.attention ? styles.toggleOn : ''}`} aria-pressed={f.attention} onClick={() => setF((x) => ({ ...x, attention: !x.attention }))}><AlertTriangle size={11} /> À surveiller</button>
            <button type="button" className={m.clearBtn} onClick={() => setF(INIT)} disabled={active === 0}><X size={11} /> Effacer</button>
          </div>
        </div>
      </header>

      <div className={m.content}>
        <div className={styles.toolbar}>
          <div className={styles.nav}>
            <button type="button" className={styles.navBtn} onClick={() => go(-1)} onMouseEnter={() => hoverNav(-1)} aria-label="Période précédente"><ChevronLeft size={16} /></button>
            <button type="button" className={styles.todayBtn} onClick={today}>Aujourd'hui</button>
            <button type="button" className={styles.navBtn} onClick={() => go(1)} onMouseEnter={() => hoverNav(1)} aria-label="Période suivante"><ChevronRight size={16} /></button>
          </div>
          <h2 className={styles.title} aria-live="polite">{titleFor(view, anchor)}{win.isFetching && <i className={m.pulse} aria-label="Chargement" />}</h2>
          <div className={styles.summary}>
            <span><b>{stats.total}</b> mission(s)</span>
            <span><b>{stats.planned}</b> planifiée(s)</span>
            <span><b>{stats.immediate}</b> immédiate(s)</span>
            {stats.noArtisan > 0 && <span className={styles.warnTxt}><b>{stats.noArtisan}</b> sans artisan</span>}
            {stats.done > 0 && <span><b>{formatCurrency(stats.revenue)}</b> encaissés ({stats.done} terminée(s))</span>}
          </div>
        </div>

        {win.isError ? (
          <div className={m.errorBox}><strong>Erreur :</strong> {win.error?.message || 'Chargement impossible'}<div><Button variant="outline" size="sm" onClick={() => win.refetch()}>Réessayer</Button></div></div>
        ) : (
          <div className={`${styles.layout} ${side ? styles.withSide : ''}`}>
            <div className={`${styles.main} ${win.isPlaceholderData ? m.dim : ''}`}>
              {win.isLoading ? <Fallback /> : (
                <Suspense fallback={<Fallback />}>
                  {win.data?.truncated && <p className={m.modalWarn}><AlertTriangle size={14} /><span>Affichage limité aux 2 500 premières missions de la période : affinez avec les filtres.</span></p>}
                  {view === 'month' && <MonthView from={from} anchor={anchor} items={items} onOpen={setOpen} onDay={toDay} />}
                  {view === 'week' && <TimeGrid from={from} days={7} items={items} onOpen={setOpen} onDay={toDay} />}
                  {view === 'day' && <TimeGrid from={from} days={1} items={items} onOpen={setOpen} onDay={toDay} />}
                  {view === 'agenda' && <AgendaView from={from} days={14} items={items} onOpen={setOpen} />}
                </Suspense>
              )}
              <p className={styles.legend}>
                {['PENDING', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'INCIDENT'].map((s) => <span key={s}><i style={{ background: `var(--c-${s}, currentColor)` }} className={styles[`lg_${s}`]} />{statusBadge(s).label}</span>)}
                <span className={styles.lgNote}>⚡ immédiate (placée à l'heure de la demande) · ← → naviguer · T aujourd'hui · M S J A changer de vue</span>
              </p>
            </div>
            {side && <Suspense fallback={null}><InsightsPanel onOpen={setOpen} onDay={toDay} onAlert={onAlert} /></Suspense>}
          </div>
        )}
      </div>

      {open && <Suspense fallback={null}><MissionDrawer key={open.id_mission} seed={open} onClose={close} onCopy={copy} onOpenPage={openPage} onAction={(_, row) => openPage(row)} /></Suspense>}
    </div>
  )
}

export default Calendar
