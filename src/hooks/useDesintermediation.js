import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'

export const DESINTER_TYPES = {
  PHONE_NUMBER: 'Numéro de téléphone',
  EMAIL: 'Adresse e-mail',
  EXTERNAL_LINK: 'Lien externe',
  SOCIAL_HANDLE: 'Réseau social',
  CONTACT_REQUEST: 'Échange de contact',
  PAYMENT_OFFPLATFORM: 'Paiement hors plateforme',
  OFFPLATFORM_MEETING: 'Accord / rendez-vous hors app',
  NO_MISSION_AFTER_CONTACT: 'Échanges sans mission',
  KEYWORDS: 'Mots-clés',
}

export const useDesinterOverview = (days = 30) =>
  useQuery({
    queryKey: ['desinter', 'overview', days],
    queryFn: () => adminRpc('desinter_overview', { p_days: days }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  })

export const useDesinterList = ({ status, severity, type, search, page = 1, pageSize = 25 }) =>
  useQuery({
    queryKey: ['desinter', 'list', status, severity, type, search, page, pageSize],
    queryFn: () =>
      adminRpc('desinter_list', {
        p_status: status || null,
        p_severity: severity || null,
        p_type: type || null,
        p_search: search || null,
        p_limit: pageSize,
        p_offset: (page - 1) * pageSize,
      }),
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  })

export const useDesinterReview = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, status, notes }) =>
      adminRpc('desinter_review', { p_alert_id: id, p_status: status, p_notes: notes ?? null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['desinter'] })
      toast.success('Alerte mise à jour')
    },
    onError: (e) => toast.error(e?.message || 'Action impossible'),
  })
}
