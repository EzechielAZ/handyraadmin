import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'

// Une micro-requête par bloc d'écran ; `enabled` permet de les déclencher à la demande (chargement différé).
const q = (key, fn, args, enabled = true, staleTime = 60_000) =>
  useQuery({ queryKey: ['notif-center', key, args], queryFn: () => adminRpc(fn, args), enabled, staleTime, placeholderData: (p) => p })

export const useNotifKpis = (days, enabled) => q('kpis', 'notif_kpis', { p_days: days }, enabled)
export const useNotifSeries = (days, enabled) => q('series', 'notif_series', { p_days: days }, enabled)
export const useNotifBySubtype = (days, enabled) => q('by-subtype', 'notif_by_subtype', { p_days: days }, enabled)
export const useNotifDevices = (enabled) => q('devices', 'notif_devices', undefined, enabled)
export const useNotifImages = (enabled = true) => q('images', 'notif_images', undefined, enabled, 30_000)

const useWrite = (fn, ok) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (args) => adminRpc(fn, args),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notif-center', 'images'] }); qc.invalidateQueries({ queryKey: ['notif-center', 'by-subtype'] }); if (ok) toast.success(ok) },
    onError: (e) => toast.error(e.message || 'Action impossible'),
  })
}
/** { p_id?, p_code?, p_label, p_url, p_alt, p_tone, p_subtype, p_active } */
export const useImageUpsert = () => useWrite('notif_image_upsert', 'Image enregistrée')
export const useImageActive = () => useWrite('notif_image_set_active')

export const useNotifTemplates = (enabled = true) => q('templates', 'notif_templates', undefined, enabled, 30_000)
const useTplWrite = (fn, ok) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (args) => adminRpc(fn, args),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['notif-center', 'templates'] }); if (ok) toast.success(ok) },
    onError: (e) => toast.error(e.message || 'Action impossible'),
  })
}
/** { p_subtype, p_audience, p_title, p_body, p_active } */
export const useTemplateUpsert = () => useTplWrite('notif_template_upsert', 'Modèle enregistré')
export const useTemplateDelete = () => useTplWrite('notif_template_delete', 'Texte d\'origine rétabli')
