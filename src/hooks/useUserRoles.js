import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'
import { supabase } from '../lib/supabase'
import { getAdminId } from '../lib/admin'

const key = (userId) => ['user-roles', userId]

/** Rôles projet + accès dashboard d'un utilisateur, catalogues et historique (admin.user_roles_get). */
export const useUserRoles = (userId) =>
  useQuery({ queryKey: key(userId), queryFn: () => adminRpc('user_roles_get', { p_user_id: userId }), enabled: !!userId, staleTime: 15_000 })

const SKIP = { no_email: 'Aucun e-mail pour cet utilisateur : il n\'a pas été notifié', already_sent: 'E-mail déjà envoyé' }

/** E-mail « rôle attribué / retiré » via l'Edge Function send-role-email. Ne lève jamais. */
export const notifyRole = async (eventId) => {
  try {
    const adminId = await getAdminId()
    const { data, error } = await supabase.functions.invoke('send-role-email', { body: { eventId, adminId } })
    if (error) throw error
    if (data?.skipped) { toast(SKIP[data.skipped] || 'E-mail non envoyé'); return }
    if (data?.error) throw new Error(data.error)
    toast.success('L\'utilisateur a été notifié par e-mail')
  } catch (e) {
    toast.error('Rôle enregistré, mais e-mail non envoyé : ' + (e?.message || 'erreur'))
  }
}

/** action : 'grantProject' {code, note} | 'revokeProject' {code} | 'grantAccess' {roleName, expiresAt} | 'revokeAccess' */
export const useUserRoleAction = (userId) => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ action, ...a }) => {
      const r = action === 'grantProject' ? await adminRpc('user_project_role_grant', { p_user_id: userId, p_code: a.code, p_note: a.note || null })
        : action === 'revokeProject' ? await adminRpc('user_project_role_revoke', { p_user_id: userId, p_code: a.code })
        : action === 'grantAccess' ? await adminRpc('user_access_role_grant', { p_user_id: userId, p_role_name: a.roleName, p_expires_at: a.expiresAt || null })
        : await adminRpc('user_access_role_revoke', { p_user_id: userId })
      await notifyRole(r.eventId)
      return r
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(userId) }),
    onError: (e) => toast.error(e?.message || 'Action impossible'),
  })
}
