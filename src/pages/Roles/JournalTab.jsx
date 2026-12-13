import { useState, useEffect } from 'react'
import { Search, Mail, MailX, UserPlus, UserMinus } from 'lucide-react'
import { Button, Select, Spinner } from '../../components/ui'
import { useRolesEvents } from '../../hooks/useRolesAdmin'
import { formatDate } from '../../utils/formatters'
import { accessLabel, SCOPE_LABEL, ago } from './rolesConfig'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

const SIZE = 25
const SCOPES = [{ value: 'all', label: 'Tous les types' }, { value: 'ACCESS', label: 'Accès dashboard' }, { value: 'PROJECT', label: 'Rôles projet' }, { value: 'PERMISSION', label: 'Permissions' }, { value: 'ROLE', label: 'Rôles d\'accès' }]

export default function JournalTab() {
  const [scope, setScope] = useState('all')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => { setSearch(q); setPage(0) }, 300); return () => clearTimeout(t) }, [q])
  const { data, isLoading, isFetching } = useRolesEvents({ scope: scope === 'all' ? null : scope, search, page, size: SIZE })
  const total = data?.total || 0

  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Journal des changements</span><span className={m.panelHint}>{total} événement(s)</span></div>
      <div className={m.panelBody}>
        <div className={s.toolbar}>
          <label className={s.search}><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Membre, auteur ou rôle…" /></label>
          <div style={{ width: 190 }}><Select options={SCOPES} value={scope} onChange={(v) => { setScope(v); setPage(0) }} /></div>
          {isFetching && !isLoading && <Spinner size="sm" />}
        </div>
        {isLoading ? <div className={m.loading}><Spinner size="lg" /></div>
          : !data?.rows.length ? <div className={s.empty}>Aucun événement.</div> : (
            <div className={s.wrap}>
              <table className={s.tbl}>
                <thead><tr><th>Date</th><th>Action</th><th>Membre</th><th>Rôle</th><th>Par</th><th>E-mail</th></tr></thead>
                <tbody>
                  {data.rows.map((e) => (
                    <tr key={e.id}>
                      <td><div className={s.who}><span title={formatDate(e.at)}>{ago(e.at)}</span><span>{formatDate(e.at)}</span></div></td>
                      <td><span className={`${s.pill} ${e.kind === 'GRANT' ? s.ok : s.ko}`}>{e.kind === 'GRANT' ? <UserPlus size={12} /> : <UserMinus size={12} />}{e.kind === 'GRANT' ? 'Attribué' : 'Retiré'}</span></td>
                      <td><b>{e.user || '—'}</b></td>
                      <td><div className={s.who}><b>{e.scope === 'ACCESS' ? accessLabel(e.role) : (e.scope === 'PERMISSION' || e.scope === 'ROLE') ? `${accessLabel(e.code)} · ${e.role.split(' · ').slice(1).join(' · ')}` : e.role}</b><span>{SCOPE_LABEL[e.scope] || e.scope}{e.expiresAt ? ` · jusqu'au ${formatDate(e.expiresAt)}` : ''}</span></div></td>
                      <td>{e.by || '—'}</td>
                      <td>{e.notify === 'SENT' ? <Mail size={15} className={s.yes} title="Notifié" /> : <MailX size={15} className={e.notify === 'FAILED' ? '' : s.no} style={e.notify === 'FAILED' ? { color: 'var(--danger)' } : undefined} title={e.notify === 'FAILED' ? 'E-mail en échec' : 'Non notifié'} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        {total > SIZE && (
          <div className={s.pager}>
            <span>{page * SIZE + 1}–{Math.min(total, (page + 1) * SIZE)} sur {total}</span>
            <span style={{ display: 'flex', gap: 8 }}>
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Précédent</Button>
              <Button size="sm" variant="outline" disabled={(page + 1) * SIZE >= total} onClick={() => setPage(page + 1)}>Suivant</Button>
            </span>
          </div>
        )}
      </div>
    </section>
  )
}
