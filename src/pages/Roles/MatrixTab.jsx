import { Fragment, useMemo } from 'react'
import { Check, Lock } from 'lucide-react'
import toast from 'react-hot-toast'
import { useState } from 'react'
import { Button, Modal, Spinner } from '../../components/ui'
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

  if (isLoading) return <div className={m.loading}><Spinner size="lg" /></div>
  if (!mx) return null

  const apply = ({ role, p, on }) => set.mutate({ role, permission: p.code, granted: !on }, {
    onSuccess: () => toast.success(`${p.label} · ${accessLabel(role)} : ${on ? 'retiré' : 'accordé'}`, { duration: 1800 }),
  })

  // Confirmation : retrait pour un rôle qui a des membres, ou octroi d'une permission d'écriture.
  const toggle = (role, p, on) => {
    if (!mx.canEdit || role === 'SUPER_ADMIN' || p.locked) return
    const risky = (on && (count[role] ?? 0) > 0) || (!on && p.code.startsWith('manage_')) || (!on && p.enforced && p.group === 'Communauté')
    if (risky) setAsk({ role, p, on }); else apply({ role, p, on })
  }

  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Permissions par rôle</span><span className={m.panelHint}>{mx.canEdit ? 'Cliquez une case pour accorder ou retirer' : 'Lecture seule'}</span></div>
      <div className={m.panelBody}>
        <p className={s.note}>
          <span className={`${s.pill} ${s.ok}`}>Serveur</span> = appliquée aussi par la base de données (immédiat).{' '}
          <span className={s.pill}>Menus</span> = pour l'instant ne règle que les pages visibles ; les contrôles côté serveur de ces domaines restent liés au rôle.
          Les changements s'appliquent à la prochaine connexion des membres concernés. Le Super administrateur est inaltérable.
        </p>
        <div className={s.wrap}>
          <table className={`${s.tbl} ${s.mx}`}>
            <thead><tr><th>Permission</th>{roles.map((r) => <th key={r}>{accessLabel(r)}<div className={s.code}>{count[r] ?? 0} membre(s)</div></th>)}</tr></thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.name}>
                  <tr className={s.grp}><td colSpan={roles.length + 1}>{g.name}</td></tr>
                  {g.rows.map((p) => (
                    <tr key={p.code}>
                      <td><div className={s.permCell}><span>{p.label}</span><span className={`${s.pill} ${p.enforced ? s.ok : ''}`}>{p.enforced ? 'Serveur' : 'Menus'}</span></div></td>
                      {roles.map((role) => {
                        const on = role === 'SUPER_ADMIN' || has.has(`${role}|${p.code}`)
                        const fixed = role === 'SUPER_ADMIN' || p.locked || !mx.canEdit
                        return (
                          <td key={role} className={s.mcell}>
                            <button type="button" className={`${s.mbtn} ${fixed ? s.fixed : ''}`} disabled={fixed}
                              onClick={() => toggle(role, p, on)} aria-pressed={on}
                              aria-label={`${p.label} — ${accessLabel(role)} : ${on ? 'autorisé' : 'non autorisé'}`}
                              title={p.locked && role !== 'SUPER_ADMIN' ? 'Réservée au Super administrateur' : undefined}>
                              {on ? <span className={s.dotYes}><Check size={14} strokeWidth={3} /></span>
                                : p.locked ? <span className={s.dotNo}><Lock size={12} className={s.lockI} /></span> : <span className={s.dotNo} />}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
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
