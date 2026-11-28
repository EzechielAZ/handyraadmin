import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../../lib/adminRpc'

const KEY = ['tests', 'releases']
export const useTestReleases = () => useQuery({ queryKey: KEY, queryFn: () => adminRpc('docs_apprelease_list'), staleTime: 60_000 })

export const useTestReleaseMutations = () => {
  const qc = useQueryClient()
  const done = (msg) => () => { qc.invalidateQueries({ queryKey: KEY }); toast.success(msg) }
  const fail = (e) => toast.error(e?.message || 'Erreur')
  const save = useMutation({ mutationFn: (payload) => adminRpc('docs_apprelease_save', { p_payload: payload }), onSuccess: done('Version enregistrée'), onError: fail })
  const remove = useMutation({ mutationFn: (id) => adminRpc('docs_apprelease_delete', { p_id: id }), onSuccess: done('Version supprimée'), onError: fail })
  return { save, remove }
}
