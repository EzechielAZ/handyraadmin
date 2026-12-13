import { Fragment, useMemo } from 'react'
import { Check } from 'lucide-react'
import { buildMatrix, ACCESS_ORDER, accessLabel } from './rolesConfig'
import m from '../Missions/Missions.module.css'
import s from './Roles.module.css'

export default function MatrixTab({ data }) {
  const groups = useMemo(buildMatrix, [])
  const count = Object.fromEntries(data.accessRoles.map((r) => [r.roleName, r.members]))
  return (
    <section className={m.panel}>
      <div className={m.panelHead}><span className={m.panelLabel}>Pages accessibles par rôle</span><span className={m.panelHint}>Lecture seule</span></div>
      <div className={m.panelBody}>
        <p className={s.note}>Générée à partir des menus du dashboard : elle reflète ce que chaque rôle voit réellement. Les contrôles côté serveur appliquent les mêmes rôles (lecture/écriture).</p>
        <div className={s.wrap}>
          <table className={`${s.tbl} ${s.mx}`}>
            <thead><tr><th>Page</th>{ACCESS_ORDER.map((r) => <th key={r}>{accessLabel(r)}<div className={s.code}>{count[r] ?? 0} membre(s)</div></th>)}</tr></thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.id}>
                  <tr className={s.grp}><td colSpan={ACCESS_ORDER.length + 1}>{g.label}</td></tr>
                  {g.rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.label}</td>
                      {ACCESS_ORDER.map((role) => (
                        <td key={role} className={s.mcell}>{r.access[role] ? <span className={s.dotYes} role="img" aria-label="Autorisé"><Check size={14} strokeWidth={3} /></span> : <span className={s.dotNo} role="img" aria-label="Non autorisé" />}</td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )
}
