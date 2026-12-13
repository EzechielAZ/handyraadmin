import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../lib/adminRpc'
import { notifyRole } from './useUserRoles'

const OVERVIEW = ['roles-admin', 'overview']

export const useRolesOverview = () =>
  useQuery({ queryKey: OVERVIEW, queryFn: () => adminRpc('roles_overview'), staleTime: 30_000 })

export const useRolesEvents = ({ scope, search, page, size = 25 }, enabled = true) =>
  useQuery({
    queryKey: ['roles-admin', 'events', scope, search, page],
    queryFn: () => adminRpc('roles_events', { p_limit: size, p_offset: page * size, p_scope: scope || null, p_search: search || null }),
    enabled, placeholderData: (p) => p, staleTime: 15_000,
  })

export const useFindUsers = (q) =>
  useQuery({
    queryKey: ['roles-admin', 'find', q],
    queryFn: () => adminRpc('roles_find_users', { p_q: q }),
    enabled: (q || '').trim().length >= 2, staleTime: 30_000,
  })

/** { action: 'grantProject'|'revokeProject'|'grantAccess'|'revokeAccess', userId, code?, note?, roleName?, expiresAt? } */
export const useRoleChange = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ action, userId, ...a }) => {
      const r = action === 'grantProject' ? await adminRpc('user_project_role_grant', { p_user_id: userId, p_code: a.code, p_note: a.note || null })
        : action === 'revokeProject' ? await adminRpc('user_project_role_revoke', { p_user_id: userId, p_code: a.code })
        : action === 'grantAccess' ? await adminRpc('user_access_role_grant', { p_user_id: userId, p_role_name: a.roleName, p_expires_at: a.expiresAt || null })
        : await adminRpc('user_access_role_revoke', { p_user_id: userId })
      await notifyRole(r.eventId)
      return r
    },
    onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['roles-admin'] }); qc.invalidateQueries({ queryKey: ['user-roles', v.userId] }) },
    onError: (e) => toast.error(e?.message || 'Action impossible'),
  })
}

export const useProjectRoleUpsert = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (a) => adminRpc('project_role_upsert', { p_code: a.code, p_label: a.label, p_description: a.description || null, p_is_active: a.isActive }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['roles-admin'] }); toast.success('Rôle enregistré') },
    onError: (e) => toast.error(e?.message || 'Enregistrement impossible'),
  })
}

const MATRIX = ['roles-admin', 'matrix']
export const useRolesMatrix = () =>
  useQuery({ queryKey: MATRIX, queryFn: () => adminRpc('roles_permissions_matrix'), staleTime: 30_000 })

/** Active/retire une permission d'un rôle (SUPER_ADMIN), mise à jour optimiste. */
export const usePermissionSet = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ role, permission, granted }) => adminRpc('role_permission_set', { p_role: role, p_permission: permission, p_granted: granted }),
    onMutate: async ({ role, permission, granted }) => {
      await qc.cancelQueries({ queryKey: MATRIX })
      const prev = qc.getQueryData(MATRIX)
      qc.setQueryData(MATRIX, (d) => d && ({
        ...d,
        grants: granted ? [...d.grants, { role, permission }] : d.grants.filter((g) => !(g.role === role && g.permission === permission)),
      }))
      return { prev }
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(MATRIX, ctx.prev); toast.error(e?.message || 'Modification impossible') },
    onSettled: () => { qc.invalidateQueries({ queryKey: MATRIX }); qc.invalidateQueries({ queryKey: ['roles-admin', 'events'] }) },
  })
}

export const useAccessRoleUpsert = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (a) => adminRpc('access_role_upsert', { p_name: a.name, p_label: a.label, p_description: a.description || null, p_copy_from: a.copyFrom || null, p_is_active: a.isActive ?? true }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ['roles-admin'] }); qc.invalidateQueries({ queryKey: ['user-roles'] }); toast.success(r?.created ? 'Rôle créé' : 'Rôle enregistré') },
    onError: (e) => toast.error(e?.message || 'Enregistrement impossible'),
  })
}
