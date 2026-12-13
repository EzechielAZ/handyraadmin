import React, { useState } from 'react'
import { Plus, X, ShieldCheck, Tag, Mail, MailX, Clock } from 'lucide-react'
import { Button, Modal, Select, Spinner } from '../../components/ui'
import { useUserRoles, useUserRoleAction } from '../../hooks/useUserRoles'
import { formatDate } from '../../utils/formatters'
import styles from './RolesCard.module.css'

const ACCESS_LABEL = { ADMIN: 'Administrateur', MODERATOR: 'Modérateur', FINANCE: 'Finance', OPERATIONS: 'Opérations', MARKETING: 'Marketing' }
let dyn = {}
const accessName = (n) => dyn[n] || ACCESS_LABEL[n] || n

/** Carte « Rôles » de la fiche utilisateur : rôles projet (étiquettes) + accès dashboard, avec notification e-mail. */
const RolesCard = ({ user }) => {
  const { data, isLoading } = useUserRoles(user.id_user)
  const act = useUserRoleAction(user.id_user)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)   // { action, code?, label, scope }

  if (isLoading) return <div className={styles.card}><Spinner size="sm" /></div>
  if (!data) return null
  const { projectRoles, accessRole, catalog, canManageAccess, hasEmail, history } = data
  dyn = Object.fromEntries(catalog.access.map((r) => [r.roleName, r.label]))

  const doRevoke = () => act.mutate(
    confirm.scope === 'PROJECT' ? { action: 'revokeProject', code: confirm.code } : { action: 'revokeAccess' },
    { onSuccess: () => setConfirm(null) })

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <h3>Rôles</h3>
        <Button size="sm" variant="outline" icon={Plus} onClick={() => setOpen(true)}>Attribuer un rôle</Button>
      </div>

      <div className={styles.block}>
        <div className={styles.label}><Tag size={13} /> Rôles projet</div>
        {projectRoles.length === 0 ? <p className={styles.empty}>Aucun rôle projet.</p> : (
          <ul className={styles.list}>
            {projectRoles.map((r) => (
              <li key={r.code} className={styles.item}>
                <div>
                  <strong>{r.label}</strong>
                  <span>{r.note ? `${r.note} · ` : ''}depuis le {formatDate(r.grantedAt)}{r.grantedBy ? ` · par ${r.grantedBy}` : ''}</span>
                </div>
                <button className={styles.x} title="Retirer ce rôle" onClick={() => setConfirm({ scope: 'PROJECT', code: r.code, label: r.label })}><X size={14} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={styles.block}>
        <div className={styles.label}><ShieldCheck size={13} /> Accès au dashboard</div>
        {!accessRole ? <p className={styles.empty}>Aucun accès.</p> : (
          <ul className={styles.list}>
            <li className={styles.item}>
              <div>
                <strong>{accessName(accessRole.roleName)}</strong>
                <span>{accessRole.expiresAt ? `jusqu'au ${formatDate(accessRole.expiresAt)}` : 'sans date de fin'}{accessRole.grantedBy ? ` · par ${accessRole.grantedBy}` : ''}</span>
              </div>
              {canManageAccess && accessRole.roleName !== 'SUPER_ADMIN' && (
                <button className={styles.x} title="Retirer l'accès" onClick={() => setConfirm({ scope: 'ACCESS', label: accessName(accessRole.roleName) })}><X size={14} /></button>
              )}
            </li>
          </ul>
        )}
      </div>

      {history.length > 0 && (
        <div className={styles.block}>
          <div className={styles.label}><Clock size={13} /> Historique</div>
          <ul className={styles.hist}>
            {history.map((h, i) => (
              <li key={i}>
                <span>{h.kind === 'GRANT' ? 'Attribué' : 'Retiré'} · <b>{h.scope === 'ACCESS' ? accessName(h.label) : h.label}</b></span>
                <em>{formatDate(h.at)}{h.by ? ` · ${h.by}` : ''}
                  {h.notify === 'SENT' ? <Mail size={12} className={styles.ok} title="Notifié par e-mail" /> : <MailX size={12} className={styles.ko} title={h.notify === 'FAILED' ? 'E-mail en échec' : 'Non notifié'} />}
                </em>
              </li>
            ))}
          </ul>
        </div>
      )}

      <GrantModal isOpen={open} onClose={() => setOpen(false)} user={user} data={data} act={act} />

      <Modal isOpen={!!confirm} onClose={() => setConfirm(null)} title="Retirer ce rôle ?" size="sm"
        footer={<><Button variant="outline" onClick={() => setConfirm(null)}>Annuler</Button><Button variant="danger" loading={act.isPending} onClick={doRevoke}>Retirer</Button></>}>
        <p className={styles.txt}>Retirer <b>{confirm?.label}</b> à <b>{user.full_name}</b> ?
          {hasEmail ? ' Un e-mail l\'en informera.' : ' Cet utilisateur n\'a pas d\'e-mail : il ne sera pas notifié.'}
          {confirm?.scope === 'ACCESS' && ' Son accès au dashboard sera désactivé immédiatement.'}</p>
      </Modal>
    </div>
  )
}

const GrantModal = ({ isOpen, onClose, user, data, act }) => {
  const { catalog, canManageAccess, hasEmail } = data
  const [scope, setScope] = useState('PROJECT')
  const [code, setCode] = useState(null)
  const [note, setNote] = useState('')
  const [until, setUntil] = useState('')
  const owned = new Set(data.projectRoles.map((r) => r.code))
  const opts = scope === 'PROJECT'
    ? catalog.project.filter((r) => !owned.has(r.code)).map((r) => ({ value: r.code, label: r.label }))
    : catalog.access.map((r) => ({ value: r.roleName, label: accessName(r.roleName) }))
  const desc = scope === 'PROJECT' ? catalog.project.find((r) => r.code === code)?.description : catalog.access.find((r) => r.roleName === code)?.description
  const reset = () => { setCode(null); setNote(''); setUntil('') }
  const close = () => { reset(); setScope('PROJECT'); onClose() }

  const submit = () => {
    const payload = scope === 'PROJECT' ? { action: 'grantProject', code, note }
      : { action: 'grantAccess', roleName: code, expiresAt: until ? new Date(`${until}T23:59:59+01:00`).toISOString() : null }
    act.mutate(payload, { onSuccess: close })
  }

  return (
    <Modal isOpen={isOpen} onClose={close} title={`Attribuer un rôle à ${user.full_name}`} size="md"
      footer={<><Button variant="outline" onClick={close}>Annuler</Button><Button disabled={!code} loading={act.isPending} onClick={submit}>Attribuer et notifier</Button></>}>
      <div className={styles.seg} role="tablist">
        <button className={scope === 'PROJECT' ? styles.on : ''} onClick={() => { setScope('PROJECT'); reset() }}>Rôle projet</button>
        {canManageAccess && <button className={scope === 'ACCESS' ? styles.on : ''} onClick={() => { setScope('ACCESS'); reset() }}>Accès dashboard</button>}
      </div>

      <Select label="Rôle" options={opts} value={code} onChange={setCode} placeholder={opts.length ? 'Choisir un rôle…' : 'Aucun rôle disponible'} />
      {desc && <p className={styles.desc}>{desc}</p>}

      {scope === 'PROJECT' ? (
        <label className={styles.field}>Précision (facultatif, visible dans l'e-mail)
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Ex. couture moderne, Cotonou" />
        </label>
      ) : (
        <>
          <label className={styles.field}>Fin de l'accès (facultatif)
            <input type="date" value={until} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <p className={styles.warn}>Ce rôle donne accès à des données d'utilisateurs. La personne se connectera avec l'e-mail de son compte Handyra.</p>
        </>
      )}

      <p className={hasEmail ? styles.info : styles.warn}>
        {hasEmail ? <><Mail size={13} /> Un e-mail sera envoyé à <b>{user.email}</b>.</> : <><MailX size={13} /> Aucun e-mail pour cet utilisateur : il ne sera pas notifié.</>}
      </p>
    </Modal>
  )
}

export default RolesCard
