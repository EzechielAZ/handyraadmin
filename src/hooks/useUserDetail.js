import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'

// Une micro-requête par section ; `enabled` déclenche le chargement à la demande (onglet ouvert / bloc visible).
export const useUserSection = (id, section, enabled = true) =>
  useQuery({
    queryKey: ['user-detail', id, section],
    queryFn: () => adminRpc('user_detail_section', { p_user_id: id, p_section: section }),
    enabled: !!id && enabled,
    staleTime: 60_000,
    retry: (n, e) => n < 1 && !/Permission|denied|refus/i.test(e?.message || ''),
  })

export const useUserActions = (id) => {
  const qc = useQueryClient()
  const done = (msg) => () => { qc.invalidateQueries({ queryKey: ['user-detail', id] }); qc.invalidateQueries({ queryKey: ['users'] }); toast.success(msg) }
  const fail = (e) => toast.error(e.message || 'Action impossible')
  const setStatus = useMutation({
    mutationFn: ({ status, reason }) => adminRpc('user_set_status', { p_user_id: id, p_status: status, p_reason: reason || null }),
    onSuccess: done('Statut mis à jour'), onError: fail,
  })
  const addNote = useMutation({
    mutationFn: ({ note }) => adminRpc('user_add_note', { p_user_id: id, p_note: note }),
    onSuccess: done('Note enregistrée'), onError: fail,
  })
  return { setStatus, addNote }
}
