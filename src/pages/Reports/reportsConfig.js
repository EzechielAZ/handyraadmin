export const STATUS = {
  OPEN: { label: 'Ouvert', color: 'warning' },
  UNDER_INVESTIGATION: { label: 'En cours d\'examen', color: 'info' },
  RESOLVED: { label: 'Résolu (fondé)', color: 'success' },
  DISMISSED: { label: 'Rejeté', color: 'secondary' },
}
export const STATUS_ORDER = ['OPEN', 'UNDER_INVESTIGATION', 'RESOLVED', 'DISMISSED']
export const STATUS_COLOR_VAR = { OPEN: 'var(--warning)', UNDER_INVESTIGATION: 'var(--info)', RESOLVED: 'var(--success)', DISMISSED: 'var(--text-3)' }
export const statusBadge = (s) => STATUS[s] || { label: s || '—', color: 'secondary' }

export const REASON = { FRAUD: 'Fraude', LATE: 'Retard', UNPROFESSIONAL: 'Non professionnel', SECURITY: 'Sécurité', OTHER: 'Autre', UNKNOWN: 'Non précisé' }
export const REASON_COLOR = { FRAUD: 'danger', SECURITY: 'danger', LATE: 'warning', UNPROFESSIONAL: 'warning', OTHER: 'secondary', UNKNOWN: 'secondary' }

export const ATTENTION = {
  PRIORITY_OPEN: 'Fraude ou sécurité non traitée',
  DISPUTE_MISMATCH: 'Litige : l\'artisan de la mission n\'est pas la personne signalée',
  STALE_OPEN: 'Ouvert depuis trop longtemps, sans prise en charge',
  STALE_INVESTIGATION: 'Examen qui traîne',
  REPEAT_REPORTED: 'Personne signalée plusieurs fois',
  MISSION_INCIDENT: 'Mission en incident',
}
export const ATTENTION_SHORT = {
  PRIORITY_OPEN: 'Urgent', DISPUTE_MISMATCH: 'Litige à vérifier', STALE_OPEN: 'Sans réponse',
  STALE_INVESTIGATION: 'Examen long', REPEAT_REPORTED: 'Récidive', MISSION_INCIDENT: 'Incident',
}
export const ATTENTION_OPTIONS = [
  { value: 'all', label: 'Tous les signalements' }, { value: 'ANY', label: 'À traiter en priorité' },
  ...Object.keys(ATTENTION_SHORT).map((k) => ({ value: k, label: ATTENTION_SHORT[k] })),
]
export const REASON_OPTIONS = [{ value: 'all', label: 'Tous les motifs' }, ...Object.entries(REASON).map(([value, label]) => ({ value, label }))]
export const ROLE = { CLIENT: 'Client', ARTISAN: 'Artisan', ADMIN: 'Admin', INCONNU: 'Inconnu' }
export const DISPUTE = { PENDING: 'En attente', CONFIRMED: 'Confirmé', REJECTED: 'Annulé' }
export const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export const TABS = [{ id: 'overview', label: 'Vue d\'ensemble' }, { id: 'analytics', label: 'Analyses' }, { id: 'reports', label: 'Signalements' }]

export const num = (v) => Number(v) || 0
export const shortId = (id) => (id ? String(id).slice(0, 8) : '')
export const hoursLabel = (h) => {
  if (h == null) return '—'
  const n = Number(h)
  if (n < 1) return '< 1 h'
  if (n < 48) return `${Math.round(n)} h`
  return `${Math.round(n / 24)} j`
}
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
