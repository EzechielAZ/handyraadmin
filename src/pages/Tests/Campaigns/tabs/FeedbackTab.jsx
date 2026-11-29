import { useQuery } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { Spinner } from '../../../../components/ui'
import { DocsEmptyState, DocsErrorState } from '../../../../components/docs'
import { adminRpc } from '../../../../lib/adminRpc'
import s from './FeedbackTab.module.css'

const when = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const Stars = ({ n }) => (
  <span className={s.stars} aria-label={`${n} sur 5`}>
    {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={14} className={i <= n ? s.on : s.off} fill={i <= n ? 'currentColor' : 'none'} />)}
  </span>
)

export const FeedbackTab = ({ campaign }) => {
  const q = useQuery({ queryKey: ['tests', 'feedback', campaign.id_campaign], queryFn: () => adminRpc('docs_test_feedback_list', { p_campaign_id: campaign.id_campaign }) })
  if (q.isLoading) return <Spinner />
  if (q.isError) return <DocsErrorState error={q.error} onRetry={q.refetch} title="Impossible de charger les avis" />
  const list = q.data || []
  if (!list.length) return <DocsEmptyState icon="Star" title="Aucun avis pour le moment" description="Les testeurs sont invités à donner leur avis après 3 scénarios, puis à intervalles, et à la fin." />
  const avg = (list.reduce((a, f) => a + f.rating, 0) / list.length).toFixed(1)
  return (
    <div className={s.wrap}>
      <div className={s.summary}><b>{avg}</b><span>/ 5 · {list.length} avis</span></div>
      {list.map((f) => (
        <article key={f.id} className={s.card}>
          <header>
            <div><b>{f.tester}</b><span className={s.meta}>{f.device ? ` · ${f.device}` : ''}</span></div>
            <Stars n={f.rating} />
          </header>
          <div className={s.meta}>{f.kind === 'FINAL' ? 'Avis final' : 'Avis intermédiaire'} · après {f.doneCount} scénario{f.doneCount > 1 ? 's' : ''} · {when(f.createdAt)}</div>
          {f.liked && <p><em>👍 Ce qui plaît</em>{f.liked}</p>}
          {f.improve && <p><em>👎 Ce qui gêne</em>{f.improve}</p>}
          {f.suggestions && <p><em>💡 Suggestions</em>{f.suggestions}</p>}
        </article>
      ))}
    </div>
  )
}
