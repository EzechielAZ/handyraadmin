import { useState } from 'react'
import { Plus, X, ShieldCheck, ShieldAlert } from 'lucide-react'
import { Button, Modal } from '../../components/ui'
import { useRoleChange } from '../../hooks/useRolesAdmin'
import { formatDate } from '../../utils/formatters'
import { relativeTime } from '../Missions/missionsConfig'
import { accessLabel, ACCESS_ORDER } from './rolesConfig'
import GrantModal from './GrantModal'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

export default function MembersTab({ data }) {
  const [grant, setGrant] = useState(null)       // { scope, code }
  const [revoke, setRevoke] = useState(null)     // { scope, userId, name, code, label }
  const change = useRoleChange()
  const members = [...data.accessMembers].sort((a, b) => ACCESS_ORDER.indexOf(a.roleName) - ACCESS_ORDER.indexOf(b.roleName))
  const label = (c) => data.projectRoles.find((r) => r.code === c)?.label || c

  const doRevoke = () => change.mutate(
    revoke.scope === 'ACCESS' ? { action: 'revokeAccess', userId: revoke.userId } : { action: 'revokeProject', userId: revoke.userId, code: revoke.code },
    { onSuccess: () => setRevoke(null) })

  return (
    <div className={m.grid}>
      <section className={`${m.panel} ${m.s6}`}>
        <div className={m.panelHead}>
          <span className={m.panelLabel}>Accès au dashboard</span>
          <span className={m.panelHint}>{members.length} compte(s)</span>
        </div>
        <div className={m.panelBody}>
          {data.canManageAccess && <div className={s.toolbar}><Button size="sm" icon={Plus} onClick={() => setGrant({ scope: 'ACCESS' })}>Donner un accès</Button></div>}
          <div className={s.wrap}>
            <table className={s.tbl}>
              <thead><tr><th>Membre</th><th>Rôle</th><th>2FA</th><th>Dernière connexion</th><th>Attribué</th><th /></tr></thead>
              <tbody>
                {members.map((x) => (
                  <tr key={x.userId}>
                    <td><div className={s.who}><b>{x.name}</b><span>{x.email}</span></div></td>
                    <td><span className={`${s.pill} ${x.roleName === 'SUPER_ADMIN' ? s.info : ''}`}>{accessLabel(x.roleName)}</span></td>
                    <td>{x.mfa ? <span className={`${s.pill} ${s.ok}`}><ShieldCheck size={12} />Activée</span> : <span className={`${s.pill} ${s.warn}`}><ShieldAlert size={12} />Non activée</span>}</td>
                    <td>{x.lastSignIn ? relativeTime(x.lastSignIn) : <span className={s.code}>Jamais</span>}</td>
                    <td><div className={s.who}><span>{formatDate(x.grantedAt)}</span><span>{x.grantedBy ? `par ${x.grantedBy}` : ''}{x.expiresAt ? ` · jusqu'au ${formatDate(x.expiresAt)}` : ''}</span></div></td>
                    <td>{data.canManageAccess && x.roleName !== 'SUPER_ADMIN' && (
                      <button type="button" className={s.iconBtn} title="Retirer l'accès" onClick={() => setRevoke({ scope: 'ACCESS', userId: x.userId, name: x.name, label: accessLabel(x.roleName) })}><X size={15} /></button>)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className={`${m.panel} ${m.s6}`}>
        <div className={m.panelHead}><span className={m.panelLabel}>Rôles projet attribués</span><span className={m.panelHint}>{data.projectMembers.length} attribution(s)</span></div>
        <div className={m.panelBody}>
          <div className={s.toolbar}><Button size="sm" variant="outline" icon={Plus} onClick={() => setGrant({ scope: 'PROJECT' })}>Attribuer un rôle projet</Button></div>
          {data.projectMembers.length === 0 ? <div className={s.empty}>Aucun rôle projet attribué pour le moment.</div> : (
            <div className={s.wrap}>
              <table className={s.tbl}>
                <thead><tr><th>Membre</th><th>Rôle</th><th>Précision</th><th>Attribué</th><th /></tr></thead>
                <tbody>
                  {data.projectMembers.map((x) => (
                    <tr key={`${x.userId}-${x.roleCode}`}>
                      <td><b>{x.name}</b></td>
                      <td><span className={s.pill}>{label(x.roleCode)}</span></td>
                      <td>{x.note || <span className={s.code}>—</span>}</td>
                      <td><div className={s.who}><span>{formatDate(x.grantedAt)}</span><span>{x.grantedBy ? `par ${x.grantedBy}` : ''}</span></div></td>
                      <td><button type="button" className={s.iconBtn} title="Retirer ce rôle" onClick={() => setRevoke({ scope: 'PROJECT', userId: x.userId, name: x.name, code: x.roleCode, label: label(x.roleCode) })}><X size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {grant && <GrantModal isOpen onClose={() => setGrant(null)} data={data} initialScope={grant.scope} />}

      <Modal isOpen={!!revoke} onClose={() => setRevoke(null)} title="Retirer ce rôle ?" size="sm"
        footer={<><Button variant="outline" onClick={() => setRevoke(null)}>Annuler</Button><Button variant="danger" loading={change.isPending} onClick={doRevoke}>Retirer</Button></>}>
        <p>Retirer <b>{revoke?.label}</b> à <b>{revoke?.name}</b> ? Un e-mail l'en informera.{revoke?.scope === 'ACCESS' && ' Son accès au dashboard sera désactivé immédiatement.'}</p>
      </Modal>
    </div>
  )
}
