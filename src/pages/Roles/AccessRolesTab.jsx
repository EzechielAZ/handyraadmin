import { useState } from 'react'
import { Plus, Pencil, Lock, Grid3x3 } from 'lucide-react'
import { Button, Modal, Select } from '../../components/ui'
import { useAccessRoleUpsert } from '../../hooks/useRolesAdmin'
import { slugCode } from './rolesConfig'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

const EMPTY = { name: '', label: '', description: '', copyFrom: null, isActive: true, isNew: true, isSystem: false }

export default function AccessRolesTab({ data, onOpenMatrix }) {
  const [edit, setEdit] = useState(null)
  const save = useAccessRoleUpsert()
  const canEdit = data.canManageAccess
  const templates = [{ value: 'none', label: 'Aucune (partir de zéro)' },
    ...data.accessRoles.filter((r) => r.isActive && r.roleName !== 'SUPER_ADMIN').map((r) => ({ value: r.roleName, label: `${r.label} (${r.perms} permissions)` }))]

  const onLabel = (e) => { const v = e.target.value; setEdit((x) => ({ ...x, label: v, ...(x.isNew ? { name: slugCode(v) } : {}) })) }
  const submit = () => save.mutate({ ...edit, copyFrom: edit.copyFrom === 'none' ? null : edit.copyFrom }, {
    onSuccess: (r) => { setEdit(null); if (r?.created) onOpenMatrix() },
  })

  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Rôles d'accès au dashboard</span><span className={m.panelHint}>{data.accessRoles.length} rôle(s)</span></div>
      <div className={m.panelBody}>
        {canEdit && <div className={s.toolbar}><Button size="sm" icon={Plus} onClick={() => setEdit({ ...EMPTY, copyFrom: 'none' })}>Nouveau rôle d'accès</Button></div>}
        <div className={s.cards}>
          {data.accessRoles.map((r) => (
            <article key={r.roleName} className={`${s.card} ${r.isActive ? '' : s.off}`}>
              <div className={s.cardHead}>
                <b>{r.label}</b>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {r.isSystem && <span className={s.pill}><Lock size={11} />Système</span>}
                  {!r.isActive && <span className={`${s.pill} ${s.warn}`}>Désactivé</span>}
                  {canEdit && r.roleName !== 'SUPER_ADMIN' && (
                    <button type="button" className={`${s.iconBtn} ${s.iconBtnN}`} title="Modifier" onClick={() => setEdit({ name: r.roleName, label: r.label, description: r.description || '', isActive: r.isActive, isNew: false, isSystem: r.isSystem })}><Pencil size={14} /></button>)}
                </span>
              </div>
              <p>{r.description || 'Sans description.'}</p>
              <div className={s.cardFoot}>
                <span className={s.code}>{r.roleName}</span>
                <span>{r.members} membre(s) · {r.roleName === 'SUPER_ADMIN' ? 'tout' : `${r.perms} permission(s)`}</span>
              </div>
            </article>
          ))}
        </div>
        <p className={s.note} style={{ marginTop: 14 }}><Grid3x3 size={12} style={{ verticalAlign: -1 }} /> Les permissions de chaque rôle se règlent dans l'onglet « Matrice des permissions ».</p>
      </div>

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? "Nouveau rôle d'accès" : 'Modifier le rôle'} size="md"
        footer={<><Button variant="outline" onClick={() => setEdit(null)}>Annuler</Button>
          <Button loading={save.isPending} disabled={!edit?.label?.trim() || !edit?.name} onClick={submit}>{edit?.isNew ? 'Créer le rôle' : 'Enregistrer'}</Button></>}>
        {edit && (<>
          <label className={s.field} style={{ marginTop: 0 }}>Nom affiché
            <input value={edit.label} maxLength={40} onChange={onLabel} placeholder="Ex. Support client" autoFocus />
          </label>
          <label className={s.field}>Code technique
            <input value={edit.name} disabled={!edit.isNew} maxLength={30} onChange={(e) => setEdit({ ...edit, name: slugCode(e.target.value) })} />
          </label>
          <label className={s.field}>Description
            <textarea rows={3} maxLength={300} value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          </label>
          {edit.isNew && (
            <div style={{ marginTop: 12 }}>
              <Select label="Partir des permissions de" options={templates} value={edit.copyFrom} onChange={(v) => setEdit({ ...edit, copyFrom: v })} />
              <p className={s.desc}>Les permissions réservées au Super administrateur ne sont jamais copiées. Vous ajusterez le détail dans la matrice.</p>
            </div>
          )}
          {!edit.isNew && !edit.isSystem && (
            <label className={s.field} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />
              Rôle actif (désactivé : plus attribuable ; impossible tant qu'il a des membres)
            </label>
          )}
        </>)}
      </Modal>
    </section>
  )
}
