import { useMemo } from 'react'
import { Check, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useState } from 'react'
import { Button, Modal, Spinner, Table } from '../../components/ui'
import { useRolesMatrix, usePermissionSet } from '../../hooks/useRolesAdmin'
import { accessLabel } from './rolesConfig'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

export default function MatrixTab({ data }) {
  const { data: mx, isLoading } = useRolesMatrix()
  const set = usePermissionSet()
  const [ask, setAsk] = useState(null)
  const count = Object.fromEntries(data.accessRoles.map((r) => [r.roleName, r.members]))
  const roles = (mx?.roles || []).map((r) => r.roleName)
  const has = useMemo(() => new Set((mx?.grants || []).map((g) => `${g.role}|${g.permission}`)), [mx])
  const groups = useMemo(() => {
    const out = []
    for (const p of mx?.catalog || []) {
      let g = out.find((x) => x.name === p.group)
      if (!g) { g = { name: p.group, rows: [] }; out.push(g) }
      g.rows.push(p)
    }
    return out
  }, [mx])

  function apply({ role, p, on }) { return set.mutate({ role, permission: p.code, granted: !on }, {
    onSuccess: () => toast.success(`${p.label} · ${accessLabel(role)} : ${on ? 'retiré' : 'accordé'}`, { duration: 1800 }),
  }) }

  // Confirmation : retrait pour un rôle qui a des membres, ou octroi d'une permission d'écriture.
  function toggle(role, p, on) {
    if (!mx?.canEdit) return
    if (!mx.canEdit || role === 'SUPER_ADMIN' || p.locked) return
    const risky = (on && (count[role] ?? 0) > 0) || (!on && p.code.startsWith('manage_')) || (!on && p.enforced && p.group === 'Communauté')
    if (risky) setAsk({ role, p, on }); else apply({ role, p, on })
  }

  const rows = useMemo(() => groups.flatMap((g) => [{ __group: g.name }, ...g.rows.map((p) => ({ id: p.code, p }))]), [groups])
  const columns = useMemo(() => [
    { id: 'perm', header: 'Permission', sortable: false, width: 280, cell: ({ row }) => (
      <div className={s.permCell}><span>{row.p.label}</span><span className={`${s.pill} ${row.p.enforced ? s.ok : ''}`}>{row.p.enforced ? 'Serveur' : 'Menus'}</span></div>) },
    ...roles.map((role) => ({
      id: role, sortable: false,
      header: () => <span className={s.mhead}>{accessLabel(role)}<span className={s.code}>{count[role] ?? 0} membre(s)</span></span>,
      cell: ({ row }) => {
        const p = row.p
        const on = role === 'SUPER_ADMIN' || has.has(`${role}|${p.code}`)
        const fixed = role === 'SUPER_ADMIN' || p.locked || !mx?.canEdit
        return (
          <button type="button" className={`${s.mbtn} ${fixed ? s.fixed : ''}`} disabled={fixed}
            onClick={() => toggle(role, p, on)} aria-pressed={on}
            aria-label={`${p.label} — ${accessLabel(role)} : ${on ? 'autorisé' : 'non autorisé'}`}
            title={p.locked && role !== 'SUPER_ADMIN' ? 'Réservée au Super administrateur' : undefined}>
            {on ? <span className={s.dotYes}><Check size={14} strokeWidth={3} /></span>
              : p.locked ? <span className={s.dotNo}><Lock size={12} className={s.lockI} /></span> : <span className={s.dotNo} />}
          </button>)
      },
    })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [roles, has, mx, count])

  if (isLoading) return <div className={m.loading}><Spinner size="lg" /></div>
  if (!mx) return null

  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Permissions par rôle</span><span className={m.panelHint}>{mx.canEdit ? 'Cliquez une case pour accorder ou retirer' : 'Lecture seule'}</span></div>
      <div className={m.panelBody}>
        <p className={s.note}>
          <span className={`${s.pill} ${s.ok}`}>Serveur</span> = appliquée aussi par la base de données (immédiat).{' '}
          <span className={s.pill}>Menus</span> = pour l'instant ne règle que les pages visibles ; les contrôles côté serveur de ces domaines restent liés au rôle.
          Les changements s'appliquent à la prochaine connexion des membres concernés. Le Super administrateur est inaltérable.
        </p>
        <Table columns={columns} data={rows} rowKey="id" stickyFirstColumn />
      </div>
      <Modal isOpen={!!ask} onClose={() => setAsk(null)} title={ask?.on ? 'Retirer cette permission ?' : 'Accorder cette permission ?'} size="sm"
        footer={<><Button variant="outline" onClick={() => setAsk(null)}>Annuler</Button>
          <Button variant={ask?.on ? 'danger' : 'primary'} onClick={() => { apply(ask); setAsk(null) }}>{ask?.on ? 'Retirer' : 'Accorder'}</Button></>}>
        {ask && <p><b>{ask.p.label}</b> — rôle <b>{accessLabel(ask.role)}</b>
          {ask.on ? ` (${count[ask.role] ?? 0} membre(s) concerné(s)). Ils perdront cet accès${ask.p.enforced ? ' immédiatement' : ' à leur prochain rechargement'}.`
            : '. Les membres de ce rôle pourront effectuer cette action.'}</p>}
      </Modal>
    </section>
  )
}
