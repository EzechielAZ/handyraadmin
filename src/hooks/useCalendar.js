import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { getAdminId } from '../lib/admin'

const rpc = async (fn, args) => {
  const { data, error } = await supabase.schema('admin').rpc(fn, args)
  if (error) throw error
  return data
}

const windowOptions = (from, to, f) => ({
  queryKey: ['calendar-admin', 'window', from.toISOString(), to.toISOString(), f],
  queryFn: async () => {
    const d = await rpc('calendar_missions', {
      p_admin_id: await getAdminId(), p_from: from.toISOString(), p_to: to.toISOString(),
      p_kind: f.kind || null, p_category_id: f.category || null, p_statuses: f.status ? [f.status] : null,
      p_unassigned: f.unassigned ? true : null, p_attention: f.attention ? true : null,
    })
    return { items: d?.items || [], total: d?.total || 0, truncated: !!d?.truncated }
  },
  staleTime: 30_000,
})

export const useCalendarWindow = (from, to, f) => useQuery({ ...windowOptions(from, to, f), placeholderData: keepPreviousData })

export const usePrefetchWindow = () => {
  const qc = useQueryClient()
  return (from, to, f) => qc.prefetchQuery(windowOptions(from, to, f))
}

/* Alertes et prochaines missions : chargées seulement quand le panneau est affiché */
export const useCalendarInsights = ({ enabled = true } = {}) => useQuery({
  queryKey: ['calendar-admin', 'insights'],
  queryFn: async () => rpc('calendar_insights', { p_admin_id: await getAdminId() }),
  enabled, staleTime: 30_000, refetchInterval: 60_000,
})
