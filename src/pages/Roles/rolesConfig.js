export const SCOPE_LABEL = { ACCESS: 'Accès dashboard', PROJECT: 'Rôle projet', PERMISSION: 'Permission', ROLE: 'Rôle d\'accès' }

// Libellés des rôles d'accès : alimentés par les données serveur (rôles personnalisés inclus), repli sur les rôles système.
const BASE = { SUPER_ADMIN: 'Super administrateur', ADMIN: 'Administrateur', OPERATIONS: 'Opérations', MODERATOR: 'Modérateur', FINANCE: 'Finance', MARKETING: 'Marketing' }
let labels = { ...BASE }
export const setRoleLabels = (roles) => { labels = { ...BASE, ...Object.fromEntries((roles || []).map((r) => [r.roleName, r.label || r.roleName])) } }
export const accessLabel = (n) => labels[n] || n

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
