import { mainNavigation } from '../../constants/nav'
import { getPermissionsForRole } from '../../store/authStore'

export const ACCESS_ORDER = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'MODERATOR', 'FINANCE', 'MARKETING']
export const ACCESS_LABEL = {
  SUPER_ADMIN: 'Super administrateur', ADMIN: 'Administrateur', OPERATIONS: 'Opérations',
  MODERATOR: 'Modérateur', FINANCE: 'Finance', MARKETING: 'Marketing',
}
export const accessLabel = (n) => ACCESS_LABEL[n] || n
export const SCOPE_LABEL = { ACCESS: 'Accès dashboard', PROJECT: 'Rôle projet', PERMISSION: 'Permission' }

/** Matrice page × rôle, dérivée de la navigation : toujours alignée avec les menus réellement visibles. */
export const buildMatrix = () => {
  const perms = Object.fromEntries(ACCESS_ORDER.map((r) => [r, getPermissionsForRole(r)]))
  const can = (role, needed) => !needed || needed.some((p) => perms[role].includes(p))
  return mainNavigation
    .filter((d) => d.label && (d.children || d.path))
    .map((d) => {
      const pages = d.children || [{ id: d.id, label: d.label, permissions: d.permissions }]
      return {
        id: d.id, label: d.label,
        rows: pages.filter((p) => p.label).map((p) => ({
          id: p.id, label: p.section ? `${p.section} · ${p.label}` : p.label,
          access: Object.fromEntries(ACCESS_ORDER.map((r) => [r, can(r, p.permissions)])),
        })),
      }
    })
}

export const slugCode = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)

/** « il y a 3 j » à partir d'un horodatage ISO (sans fuseau = UTC). */
export const ago = (iso) => {
  if (!iso) return ''
  const t = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`).getTime()
  if (Number.isNaN(t)) return ''
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (sec < 45) return "à l'instant"
  const min = Math.round(sec / 60)
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  const d = Math.round(h / 24)
  if (d < 30) return `il y a ${d} j`
  const mo = Math.round(d / 30)
  return mo < 12 ? `il y a ${mo} mois` : `il y a ${Math.round(mo / 12)} an(s)`
}
