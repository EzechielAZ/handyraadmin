export const SUBTYPE_LABEL = {
  MISSION_ACCEPTED: 'Mission acceptée', ARTISAN_ON_WAY: 'Artisan en route', MISSION_IN_PROGRESS: 'Mission en cours',
  MISSION_COMPLETED: 'Mission terminée', MISSION_REASSIGNED: 'Mission réassignée', MISSION_CANCELLED: 'Mission annulée',
  PAYMENT_PENDING: 'Paiement en attente', PAYMENT_PROCEDEED: 'Paiement validé', PAYMENT_FAILED: 'Paiement échoué',
  HPRE_BONUS: 'Bonus HPRE', CHAT_NEW_MESSAGE: 'Nouveau message', SYSTEM: 'Système', INCIDENT_REPORTED: 'Incident signalé',
  QUOTE_CREATED: 'Devis reçu', QUOTE_ACCEPTED: 'Devis accepté', QUOTE_REJECTED: 'Devis refusé', QUOTE_EXPIRED: 'Devis expiré',
  WALLET_TOPUP: 'Recharge du portefeuille', MISSION_POSTED: 'Mission publiée', ESCROW_RELEASED: 'Séquestre libéré',
  MISSION_PENDING_VALIDATION: 'Mission à valider',
}
export const subLabel = (s) => SUBTYPE_LABEL[s] || (s === '—' ? 'Sans type' : s)

export const TONES = [
  { id: 'SUCCESS', label: 'Succès' }, { id: 'INFO', label: 'Information' }, { id: 'WARNING', label: 'Alerte' },
  { id: 'ERROR', label: 'Erreur' }, { id: 'ACTION', label: 'Action requise' },
]
export const TONE_LABEL = Object.fromEntries(TONES.map((t) => [t.id, t.label]))

// Exemples de texte pour l'aperçu d'écran verrouillé
export const SAMPLE = {
  title: 'Handyra', body: 'Votre notification apparaîtra ainsi sur l\'écran du téléphone.',
}
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)
export const fmtPct = (v) => `${String(v).replace('.', ',')} %`
export const PERIODS = [{ id: 7, label: '7 jours' }, { id: 30, label: '30 jours' }, { id: 90, label: '90 jours' }]
