import { useState } from 'react'
import { Plus, Pencil } from 'lucide-react'
import { Button, Modal } from '../../components/ui'
import { useProjectRoleUpsert } from '../../hooks/useRolesAdmin'
import { slugCode } from './rolesConfig'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

const EMPTY = { code: '', label: '', description: '', isActive: true, isNew: true }

export default function ProjectRolesTab({ data }) {
  const [edit, setEdit] = useState(null)
  const save = useProjectRoleUpsert()
  const set = (k) => (e) => setEdit((v) => ({ ...v, [k]: e.target.value, ...(k === 'label' && v.isNew ? { code: slugCode(e.target.value) } : {}) }))
  const submit = () => save.mutate(edit, { onSuccess: () => setEdit(null) })

  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Catalogue des rôles projet</span><span className={m.panelHint}>Badges de confiance, sans accès au dashboard</span></div>
      <div className={m.panelBody}>
        <div className={s.toolbar}><Button size="sm" icon={Plus} onClick={() => setEdit(EMPTY)}>Nouveau rôle projet</Button></div>
        <div className={s.cards}>
          {data.projectRoles.map((r) => (
            <article key={r.code} className={`${s.card} ${r.isActive ? '' : s.off}`}>
              <div className={s.cardHead}>
                <b>{r.label}</b>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnN}`} title="Modifier" onClick={() => setEdit({ ...r, isNew: false })}><Pencil size={14} /></button>
              </div>
              <p>{r.description || 'Sans description.'}</p>
              <div className={s.cardFoot}>
                <span className={s.code}>{r.code}</span>
                <span>{r.isActive ? `${r.members} membre(s)` : 'Désactivé'}</span>
              </div>
            </article>
          ))}
        </div>
      </div>

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Nouveau rôle projet' : 'Modifier le rôle projet'} size="md"
        footer={<><Button variant="outline" onClick={() => setEdit(null)}>Annuler</Button>
          <Button loading={save.isPending} disabled={!edit?.label?.trim() || !edit?.code} onClick={submit}>Enregistrer</Button></>}>
        {edit && (<>
          <label className={s.field} style={{ marginTop: 0 }}>Nom affiché
            <input value={edit.label} maxLength={60} onChange={set('label')} placeholder="Ex. Community manager" autoFocus />
          </label>
          <label className={s.field}>Code technique
            <input value={edit.code} disabled={!edit.isNew} onChange={(e) => setEdit({ ...edit, code: slugCode(e.target.value) })} />
          </label>
          <label className={s.field}>Description (visible dans l'e-mail d'attribution)
            <textarea rows={3} maxLength={300} value={edit.description || ''} onChange={set('description')} />
          </label>
          {!edit.isNew && (
            <label className={s.field} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} />
              Rôle actif (désactivé, il n'est plus proposé à l'attribution ; les attributions existantes sont conservées)
            </label>
          )}
        </>)}
      </Modal>
    </section>
  )
}
