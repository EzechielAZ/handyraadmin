import { useState, useMemo } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui'
import { DocsHeader, DocsErrorState, DocsEmptyState } from '../../components/docs'
import { useOnboardingList, ONB_STAGES, STAGE } from '../../hooks/onboarding/useOnboarding'
import { useDebounce } from '../../hooks/useDebounce'
import { formatDateShort } from '../../utils/docsFormatters'
import { CandidateDrawer } from './CandidateDrawer'
import s from './Onboarding.module.css'

const Pill = ({ stage }) => <span className={`${s.pill} ${s[`t_${STAGE[stage]?.tone}`] || ''}`}>{STAGE[stage]?.label}</span>
const BOARD = ONB_STAGES.filter((x) => x.id !== 'REJECTED')

export const OnboardingPage = () => {
  const [view, setView] = useState('board')
  const [stage, setStage] = useState(null)
  const [search, setSearch] = useState('')
  const debounced = useDebounce(search, 300)
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(null)
  const { items, stats, isLoading, isFetching, isError, error, refetch } = useOnboardingList({ search: debounced, stage: view === 'list' ? stage : null })
  const by = useMemo(() => Object.fromEntries(BOARD.map((b) => [b.id, items.filter((i) => i.stage === b.id)])), [items])
  const total = Object.values(stats).reduce((a, b) => a + b, 0)
  const pick = (id) => { setSel(id); setOpen(true) }

  return (
    <div className={s.page}>
      <DocsHeader eyebrow="Communauté" title="Onboarding des artisans"
        description="Du repérage à l'activation du compte : suivez chaque candidat, collectez son dossier par lien, validez en équipe."
        actions={<>
          <Button variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}><RefreshCw size={14} /></Button>
          <Button size="sm" onClick={() => pick(null)}><Plus size={14} /> Nouveau candidat</Button>
        </>} />

      <div className={s.funnel}>
        {ONB_STAGES.map((x) => (
          <button key={x.id} type="button" className={`${s.fCell} ${stage === x.id ? s.on : ''}`} title={x.hint}
            onClick={() => { setStage(stage === x.id ? null : x.id); setView('list') }}>
            <span className={s.fN}>{stats[x.id] || 0}</span><span className={s.fL}>{x.label}</span>
          </button>))}
      </div>

      <div className={s.bar}>
        <input className={s.search} placeholder="Rechercher un nom, téléphone, ville…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className={s.seg}>
          <button className={view === 'board' ? s.on : ''} onClick={() => { setView('board'); setStage(null) }}>Pipeline</button>
          <button className={view === 'list' ? s.on : ''} onClick={() => setView('list')}>Liste</button>
        </div>
        {stage && <button className={s.pill} onClick={() => setStage(null)} type="button">{STAGE[stage].label} ✕</button>}
      </div>

      {isError ? <DocsErrorState error={error} onRetry={refetch} />
        : !isLoading && total === 0 ? <DocsEmptyState title="Aucun candidat" description="Ajoutez un premier candidat, puis envoyez-lui son lien de dossier." />
        : view === 'board' ? (
          <div className={s.board}>
            {BOARD.map((b) => (
              <div key={b.id} className={s.col}>
                <div className={s.colHead}><span>{b.label}</span><span className={s.count}>{by[b.id]?.length || 0}</span></div>
                {(by[b.id] || []).map((c) => (
                  <button key={c.id_candidate} type="button" className={s.card} onClick={() => pick(c.id_candidate)}>
                    <span className={s.name}>{c.full_name}</span>
                    <span className={s.sub}>{[c.city, c.phone].filter(Boolean).join(' · ') || '—'}</span>
                    {c.trades?.length > 0 && <span className={s.tags}>{c.trades.slice(0, 3).map((t) => <span key={t} className={s.tag}>{t}</span>)}{c.trades.length > 3 && <span className={s.tag}>+{c.trades.length - 3}</span>}</span>}
                  </button>))}
                {!by[b.id]?.length && <div className={s.empty}>Aucun candidat</div>}
              </div>))}
          </div>
        ) : (
          <div className={s.list}>
            {items.map((c) => (
              <button key={c.id_candidate} type="button" className={s.row} onClick={() => pick(c.id_candidate)}>
                <span><span className={s.name}>{c.full_name}</span><span className={s.sub}>{c.email || '—'}</span></span>
                <span className={s.sub}>{c.phone || '—'}</span>
                <span className={s.sub}>{[c.city, (c.trades || []).slice(0, 2).join(', ')].filter(Boolean).join(' · ') || '—'}</span>
                <Pill stage={c.stage} />
                <span className={s.sub}>{formatDateShort(c.updated_at)}</span>
              </button>))}
            {!items.length && <div className={s.empty}>Aucun résultat</div>}
          </div>
        )}

      <CandidateDrawer isOpen={open} id={sel} onClose={() => setOpen(false)} />
    </div>
  )
}
export default OnboardingPage
