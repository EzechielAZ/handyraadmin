import { useQuery } from '@tanstack/react-query'
import { adminRpc } from '../lib/adminRpc'

const q = (key, fn, args, enabled = true) =>
  useQuery({ queryKey: ['activity', key, args], queryFn: () => adminRpc(fn, args), enabled, staleTime: 60_000, placeholderData: (p) => p })

export const useActivityOverview = (days) => q('overview', 'activity_overview', { p_days: days })
export const useUserActivityProfile = (id, days, enabled = true) => q('uprofile', 'user_activity_profile', { p_user_id: id, p_days: days }, enabled && !!id)
export const useUserActivityLog = (id, days, kind, enabled = true) =>
  q('ulog', 'user_activity_log', { p_user_id: id, p_days: days, p_kind: kind || null, p_limit: 120 }, enabled && !!id)
export const useApiOverview = (days) => q('api', 'api_overview', { p_days: days })
export const useUserApiLog = (id, days, enabled = true) => q('uapi', 'user_api_log', { p_user_id: id, p_days: days, p_limit: 100 }, enabled && !!id)
