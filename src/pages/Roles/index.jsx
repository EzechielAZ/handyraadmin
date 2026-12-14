import { useState, useMemo, lazy, Suspense } from 'react'
import { useQueryClient, useIsFetching } from '@tanstack/react-query'
import { RefreshCw, Users, ShieldCheck, Tag, ScrollText } from 'lucide-react'
import { Button, Spinner } from '../../components/ui'
import { Kpi } from '../Missions/missionsShared'
import { useRolesOverview } from '../../hooks/useRolesAdmin'
import { setRoleLabels } from './rolesConfig'
import { usePersistedTab } from '../../hooks/usePersistedTab'
import m from '../Missions/Missions.module.css'

const Members = lazy(() => import('./MembersTab'))
const AccessRoles = lazy(() => import('./AccessRolesTab'))
const Matrix = lazy(() => import('./MatrixTab'))
const ProjectRoles = lazy(() => import('./ProjectRolesTab'))
const Journal = lazy(() => import('./JournalTab'))

const TABS = [
  { id: 'members', label: 'Membres et accès' },
  { id: 'access', label: 'Rôles d\'accès' },
  { id: 'matrix', label: 'Matrice des permissions' },
  { id: 'project', label: 'Rôles projet' },
  { id: 'journal', label: 'Journal' },
]
const Fallback = () => <div className={m.loading}><Spinner size="lg" /></div>

export default function Roles() {
  const [tab, setTab] = usePersistedTab('roles:tab', 'members', TABS.map((t) => t.id))
  const qc = useQueryClient()
  const fetching = useIsFetching({ queryKey: ['roles-admin'] })
  const { data, isLoading, error } = useRolesOverview()

  if (data) setRoleLabels(data.accessRoles)

  const kpi = useMemo(() => data && ({
    access: data.accessMembers.length,
    noMfa: data.accessMembers.filter((x) => !x.mfa).length,
    project: data.projectMembers.length,
    roles: data.projectRoles.filter((r) => r.isActive).length,
  }), [data])

  return (
    <div className={m.page}>
      <header className={m.pageHeader}>
        <div className={m.pageHeaderInner}>
          <div className={m.headRow}>
            <nav className={m.tabs} role="tablist" aria-label="Gestion des rôles">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                  className={`${m.tab} ${tab === t.id ? m.tabActive : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
              ))}
            </nav>
            <div className={m.actions}>
              <Button variant="outline" size="md" icon={RefreshCw} isLoading={fetching > 0}
                onClick={() => qc.invalidateQueries({ queryKey: ['roles-admin'] })} aria-label="Rafraîchir" title="Rafraîchir" />
            </div>
          </div>
        </div>
      </header>

      <div className={m.content}>
        {isLoading ? <Fallback />
          : error ? <div className={m.errorBox}><strong>Erreur :</strong> {error.message || 'Chargement impossible'}</div>
          : (<>
            {tab !== 'journal' && (
              <div className={m.stats}>
                <Kpi icon={ShieldCheck} label="Accès au dashboard" value={kpi.access} sub="Comptes actifs" />
                <Kpi icon={Users} tone={kpi.noMfa ? 'warning' : 'success'} label="Sans 2FA" value={kpi.noMfa} sub={kpi.noMfa ? 'À activer ou désactiver' : 'Tous protégés'} />
                <Kpi icon={Tag} tone="info" label="Rôles projet attribués" value={kpi.project} sub="Badges de confiance" />
                <Kpi icon={ScrollText} label="Rôles projet actifs" value={kpi.roles} sub="Catalogue" />
              </div>
            )}
            <Suspense fallback={<Fallback />}>
              {tab === 'members' && <Members data={data} />}
              {tab === 'access' && <AccessRoles data={data} onOpenMatrix={() => setTab('matrix')} />}
              {tab === 'matrix' && <Matrix data={data} />}
              {tab === 'project' && <ProjectRoles data={data} />}
              {tab === 'journal' && <Journal />}
            </Suspense>
          </>)}
      </div>
    </div>
  )
}
