import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { getAdminId } from '../lib/admin'
import { useFilterStore } from '../store/filterStore'

/* Toutes les clés commencent par ['reports-admin', …] : un seul invalidateQueries rafraîchit ce qui est affiché. */
const rpc = async (fn, args) => {
  const { data, error } = await supabase.schema('admin').rpc(fn, args)
  if (error) throw error
  return data
}

const INSTANT = new Set(['alerts', 'attention', 'backlog', 'sanctions'])

/* Section de statistiques (kpis, timeseries, funnel, by_status, by_reason, resolution, roles, top_reported, …) */
export const useReportsSection = (section, { enabled = true } = {}) => {
  const { dateRange } = useFilterStore()
  const start = INSTANT.has(section) ? null : dateRange?.start || null
  const end = INSTANT.has(section) ? null : dateRange?.end || null
  return useQuery({
    queryKey: ['reports-admin', 'section', section, start, end],
    queryFn: async () => rpc('reports_section', { p_admin_id: await getAdminId(), p_section: section, p_date_start: start, p_date_end: end }),
    staleTime: INSTANT.has(section) ? 20_000 : 60_000, enabled, placeholderData: keepPreviousData,
  })
}

/* Liste paginée : filtres locaux à l'onglet */
export const buildListArgs = (adminId, dateRange, f, o = {}) => ({
  p_admin_id: adminId,
  p_search: f.search || null,
  p_statuses: f.status ? [f.status] : null,
  p_reasons: f.reason ? [f.reason] : null,
  p_attention: f.attention || null,
  p_has_evidence: f.evidence ? true : null,
  p_date_start: dateRange?.start || null,
  p_date_end: dateRange?.end || null,
  p_sort_by: f.sortBy || 'created_at',
  p_sort_dir: (f.sortDir || 'desc').toUpperCase(),
  p_page: f.page || 1,
  p_page_size: f.pageSize || 20,
  ...o,
})

export const useReportsList = (f) => {
  const { dateRange } = useFilterStore()
  return useQuery({
    queryKey: ['reports-admin', 'list', dateRange?.start || null, dateRange?.end || null, f],
    queryFn: async () => {
      const d = await rpc('reports_search', buildListArgs(await getAdminId(), dateRange, f))
      return { items: d?.items || [], total: d?.total || 0, facets: d?.facets || {} }
    },
    placeholderData: keepPreviousData, staleTime: 20_000,
  })
}

export const fetchReportsForExport = async (dateRange, f) =>
  (await rpc('reports_search', buildListArgs(await getAdminId(), dateRange, f, { p_page: 1, p_page_size: 5000 })))?.items || []

/* Fiche : core, timeline, parties, mission, comms, history, journal */
export const useReportDetail = (id, section, { enabled = true } = {}) =>
  useQuery({
    queryKey: ['reports-admin', 'detail', id, section],
    queryFn: async () => rpc('report_detail_section', { p_admin_id: await getAdminId(), p_report_id: id, p_section: section }),
    enabled: !!id && enabled, staleTime: 15_000,
  })

export const useReportActions = () => {
  const qc = useQueryClient()
  const done = (msg) => { qc.invalidateQueries({ queryKey: ['reports-admin'] }); toast.success(msg) }
  const fail = (e) => toast.error(e?.message || 'Action impossible')
  const setStatus = useMutation({
    mutationFn: async ({ id, status, note, notify }) =>
      rpc('report_set_status', { p_admin_id: await getAdminId(), p_report_id: id, p_status: status, p_note: note || null, p_notify: !!notify }),
    onSuccess: (r) => done(r?.notified ? 'Statut mis à jour · le signalant a été notifié' : 'Statut mis à jour'),
    onError: fail,
  })
  const addNote = useMutation({
    mutationFn: async ({ id, note }) => rpc('report_add_note', { p_admin_id: await getAdminId(), p_report_id: id, p_note: note }),
    onSuccess: () => done('Note ajoutée'), onError: fail,
  })
  return { setStatus, addNote }
}
