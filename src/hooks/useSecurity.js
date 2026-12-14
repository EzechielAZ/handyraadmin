import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'

const KEY = ['security-admin', 'overview']

export const useSecurityOverview = () =>
  useQuery({ queryKey: KEY, queryFn: () => adminRpc('security_overview'), staleTime: 60_000 })

export const useSecurityScan = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => adminRpc('security_scan_run'),
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); toast.success('Analyse terminée') },
    onError: (e) => toast.error(e.message || 'Analyse impossible'),
  })
}

/** { fingerprint, reason?, remove? } */
export const useSecurityException = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ fingerprint, reason, remove }) =>
      adminRpc('security_exception_set', { p_fingerprint: fingerprint, p_reason: reason ?? null, p_remove: !!remove }),
    onSuccess: (_d, v) => { qc.invalidateQueries({ queryKey: KEY }); toast.success(v.remove ? 'Risque rétabli' : 'Risque accepté') },
    onError: (e) => toast.error(e.message || 'Action impossible'),
  })
}
