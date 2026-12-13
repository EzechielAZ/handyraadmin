import { useState } from 'react'
import { Search, Mail, X } from 'lucide-react'
import { Button, Modal, Select } from '../../components/ui'
import { useFindUsers, useRoleChange } from '../../hooks/useRolesAdmin'
import { accessLabel, ACCESS_ORDER } from './rolesConfig'
import s from './Roles.module.css'

/** Attribution d'un rôle (accès dashboard ou rôle projet) à un utilisateur recherché. */
export default function GrantModal({ isOpen, onClose, data, initialScope = 'ACCESS', initialCode = null }) {
  const [scope, setScope] = useState(initialScope)
  const [q, setQ] = useState('')
  const [user, setUser] = useState(null)
  const [code, setCode] = useState(initialCode)
  const [note, setNote] = useState('')
  const [until, setUntil] = useState('')
  const found = useFindUsers(user ? '' : q)
  const change = useRoleChange()

  const options = scope === 'ACCESS'
    ? ACCESS_ORDER.filter((r) => r !== 'SUPER_ADMIN').map((r) => ({ value: r, label: accessLabel(r) }))
    : data.projectRoles.filter((r) => r.isActive).map((r) => ({ value: r.code, label: r.label }))
  const desc = scope === 'ACCESS' ? data.accessRoles.find((r) => r.roleName === code)?.description : data.projectRoles.find((r) => r.code === code)?.description
  const close = () => { setQ(''); setUser(null); setCode(initialCode); setNote(''); setUntil(''); onClose() }
  const switchScope = (v) => { setScope(v); setCode(null) }

  const submit = () => change.mutate(scope === 'ACCESS'
    ? { action: 'grantAccess', userId: user.userId, roleName: code, expiresAt: until ? new Date(`${until}T23:59:59+01:00`).toISOString() : null }
    : { action: 'grantProject', userId: user.userId, code, note }, { onSuccess: close })

  return (
    <Modal isOpen={isOpen} onClose={close} title="Attribuer un rôle" size="md"
      footer={<><Button variant="outline" onClick={close}>Annuler</Button>
        <Button disabled={!user || !code || (scope === 'ACCESS' && !user?.hasAuth)} loading={change.isPending} onClick={submit}>Attribuer et notifier</Button></>}>
      {data.canManageAccess && (
        <div className={s.seg}>
          <button type="button" className={scope === 'ACCESS' ? s.on : ''} onClick={() => switchScope('ACCESS')}>Accès dashboard</button>
          <button type="button" className={scope === 'PROJECT' ? s.on : ''} onClick={() => switchScope('PROJECT')}>Rôle projet</button>
        </div>
      )}

      {user ? (
        <div className={s.chosen}>
          <div className={s.who}><b>{user.name}</b><span>{user.email || 'Sans e-mail'}</span></div>
          <button type="button" className={`${s.iconBtn} ${s.iconBtnN}`} onClick={() => { setUser(null); setQ('') }} aria-label="Changer"><X size={15} /></button>
        </div>
      ) : (
        <>
          <label className={s.search}><Search size={15} />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher par nom ou e-mail…" />
          </label>
          {(found.data?.length > 0) && (
            <div className={s.pick}>
              {found.data.map((u) => (
                <button key={u.userId} type="button" onClick={() => setUser(u)}>
                  <span className={s.who}><b>{u.name}</b><span>{u.email || 'Sans e-mail'}</span></span>
                </button>
              ))}
            </div>
          )}
          {q.trim().length >= 2 && found.data?.length === 0 && !found.isFetching && <p className={s.desc}>Aucun compte actif trouvé.</p>}
        </>
      )}

      <div style={{ marginTop: 12 }}>
        <Select label="Rôle" options={options} value={code} onChange={setCode} placeholder="Choisir un rôle…" />
      </div>
      {desc && <p className={s.desc}>{desc}</p>}

      {scope === 'PROJECT' ? (
        <label className={s.field}>Précision (facultatif, visible dans l'e-mail)
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Ex. Instagram et TikTok" />
        </label>
      ) : (
        <>
          <label className={s.field}>Fin de l'accès (facultatif)
            <input type="date" value={until} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <div className={s.alert}>
            {code === 'MARKETING'
              ? 'Le rôle Marketing ne voit que les Analytiques (audience anonyme). Aucune donnée personnelle.'
              : 'Ce rôle donne accès à des données d\'utilisateurs. La double authentification (2FA) sera exigée dès la première connexion.'}
          </div>
          {user && !user.hasAuth && <div className={s.alert}>Ce compte n'a pas d'identifiant de connexion : accès impossible.</div>}
        </>
      )}
      {user && user.email && <p className={s.desc}><Mail size={12} style={{ verticalAlign: -2 }} /> Un e-mail sera envoyé à {user.email}.</p>}
    </Modal>
  )
}
