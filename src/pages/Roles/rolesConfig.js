import { mainNavigation } from '../../constants/nav'
import { getPermissionsForRole } from '../../store/authStore'

export const ACCESS_ORDER = ['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'MODERATOR', 'FINANCE', 'MARKETING']
export const ACCESS_LABEL = {
  SUPER_ADMIN: 'Super administrateur', ADMIN: 'Administrateur', OPERATIONS: 'Opérations',
  MODERATOR: 'Modérateur', FINANCE: 'Finance', MARKETING: 'Marketing',
}
export const accessLabel = (n) => ACCESS_LABEL[n] || n
export const SCOPE_LABEL = { ACCESS: 'Accès dashboard', PROJECT: 'Rôle projet' }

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
