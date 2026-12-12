import React from 'react'
import { RefreshCw } from 'lucide-react'
import { useReportsSection } from '../../hooks/useReportsAdmin'
import { Skeleton, SkeletonChart } from '../Missions/missionsShared'
import m from '../Missions/Missions.module.css'

/* Panneau autonome : charge SA section ; erreur locale avec « Réessayer » */
export const RPanel = ({ section, title, hint, span = 2, center, skeleton, children }) => {
  const q = useReportsSection(section)
  return (
    <section className={`${m.panel} ${m[`s${span}`]}`} aria-busy={q.isFetching}>
      <div className={m.panelHead}>
        <span className={m.panelLabel}>{title}</span>
        <span className={m.panelHint}>{q.isFetching && !q.isLoading && <i className={m.pulse} aria-label="Mise à jour" />}{hint}</span>
      </div>
      {q.isError ? (
        <div className={m.inlineError}><span>{q.error?.message || 'Chargement impossible'}</span>
          <button type="button" onClick={() => q.refetch()}><RefreshCw size={11} /> Réessayer</button></div>
      ) : q.data === undefined ? (skeleton || <Skeleton lines={5} />)
        : <div className={`${m.panelBody} ${center ? m.panelCenter : ''}`}>{children(q.data)}</div>}
    </section>
  )
}
export { SkeletonChart, Skeleton }
