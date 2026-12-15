import { Suspense, lazy, useState } from 'react'
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui'
import { usePersistedTab } from '../../hooks/usePersistedTab'
import { Skeleton } from './parts'
import { PERIODS } from './notifConfig'
import m from '../Missions/Missions.module.css'
import s from './Notifications.module.css'

// Chaque onglet est un morceau de code séparé, chargé à l'ouverture seulement.
const Overview = lazy(() => import('./Overview'))
const Performance = lazy(() => import('./Performance'))
const ImagesTab = lazy(() => import('./ImagesTab'))
const Devices = lazy(() => import('./Devices'))
const MessagesTab = lazy(() => import('./MessagesTab'))

const TABS = [
  { id: 'overview', label: 'Vue d\'ensemble' },
  { id: 'performance', label: 'Performance' },
  { id: 'images', label: 'Images' },
  { id: 'messages', label: 'Messages' },
  { id: 'devices', label: 'Appareils' },
]

export default function Notifications() {
  const qc = useQueryClient()
  const fetching = useIsFetching({ queryKey: ['notif-center'] })
  const [tab, setTab] = usePersistedTab('notif:tab', 'overview', TABS.map((t) => t.id))
  const [days, setDays] = useState(30)
  const withPeriod = tab === 'overview' || tab === 'performance'

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Notifications">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                  className={`${m.tab} ${tab === t.id ? m.tabActive : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              {withPeriod && (
                <div className={s.seg} role="group" aria-label="Période">
                  {PERIODS.map((p) => <button key={p.id} type="button" aria-pressed={days === p.id} onClick={() => setDays(p.id)}>{p.label}</button>)}
                </div>)}
              <Button variant="outline" size="md" icon={RefreshCw} isLoading={fetching > 0}
                onClick={() => qc.invalidateQueries({ queryKey: ['notif-center'] })} aria-label="Rafraîchir" title="Rafraîchir" />
            </div>
          </div>
        </div>
      </header>
      <div className={m.content}>
        <Suspense fallback={<Skeleton h={260} />}>
          {tab === 'overview' && <Overview days={days} />}
          {tab === 'performance' && <Performance days={days} />}
          {tab === 'images' && <ImagesTab onEditText={(sub) => { try { sessionStorage.setItem('notif:msg', sub) } catch { /* ignoré */ } setTab('messages') }} />}
          {tab === 'messages' && <MessagesTab />}
          {tab === 'devices' && <Devices />}
        </Suspense>
      </div>
    </div>
  )
}
