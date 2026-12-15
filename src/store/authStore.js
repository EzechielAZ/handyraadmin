import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { supabase } from '../lib/supabase'
import toast from 'react-hot-toast'

const NOT_ADMIN_MESSAGE = 'Accès réservé aux administrateurs'

// ─── Permissions par rôle admin (admin.roles) ───
// Les permissions docs_* sont alignées sur admin.docs_permissions (voir migration SQL).
export const getPermissionsForRole = (role) => {
  const permissions = {
    SUPER_ADMIN: [
      'view_dashboard',
      'view_artisans', 'review_kyc', 'moderate_artisans', 'manage_onboarding',
      'manage_missions',
      'view_users', 'set_user_status',
      'manage_payments',
      'manage_hpo',
      'manage_hardware',
      'manage_reports',
      'manage_subscriptions',
      'manage_settings',
      'manage_categories',
      'manage_app_settings',
      'manage_security',
      'view_analytics',
      'view_notifications',
      'manage_notifications',
      'export_data',
      'manage_roles',
      'view_audit_logs',
      // Documentation
      'view_docs',
      'manage_docs',
      'manage_features',
      'manage_releases',
      'manage_issues',
      'manage_pages',
      'manage_adrs',
      'manage_runbooks',
      'manage_glossary',
      // Tests de validation
      'view_tests',
      'manage_tests',
    ],
    ADMIN: [
      'view_dashboard', 'view_notifications', 'manage_notifications',
      'view_artisans', 'review_kyc', 'moderate_artisans', 'manage_onboarding',
      'manage_missions',
      'view_users', 'set_user_status',
      'manage_payments',
      'manage_hpo',
      'manage_hardware',
      'view_reports',
      'manage_subscriptions',
      'view_settings',
      'view_categories',
      // Documentation
      'view_docs',
      'manage_docs',
      'manage_features',
      'manage_releases',
      'manage_issues',
      'manage_pages',
      'manage_adrs',
      'manage_runbooks',
      'manage_glossary',
      // Tests de validation
      'view_tests',
      'manage_tests',
    ],
    MODERATOR: [
      'view_dashboard',
      'view_artisans', 'review_kyc', 'manage_onboarding',
      'view_users',
      'view_missions',
      'view_reports',
      // Documentation — lecture + écriture features/pages/issues
      'view_docs',
      'manage_features',
      'manage_pages',
      'manage_issues',
      // Tests de validation — lecture + écriture
      'view_tests',
      'manage_tests',
    ],
    // Marketing : audience uniquement (aucune donnée personnelle)
    MARKETING: ['view_analytics', 'view_notifications', 'manage_notifications'],
    FINANCE: [
      'view_dashboard',
      'view_payments',
      'manage_payments',
      'view_reports',
      'view_subscriptions',
      'export_data',
      // Documentation — lecture seule
      'view_docs',
      // Tests de validation — lecture seule
      'view_tests',
    ],
    OPERATIONS: [
      'view_dashboard',
      'manage_missions',
      'manage_onboarding',
      'manage_hpo',
      'manage_hardware',
      'view_reports',
      // Documentation — écriture features/issues
      'view_docs',
      'manage_features',
      'manage_issues',
      // Tests de validation — lecture + écriture
      'view_tests',
      'manage_tests',
    ],
  }

  return permissions[role] || []
}

// Messages d'erreur lisibles
const formatAuthError = (error) => {
  const message = error?.message || ''
  if (message === NOT_ADMIN_MESSAGE) return message
  if (/invalid login credentials/i.test(message)) return 'Email ou mot de passe incorrect'
  if (/email not confirmed/i.test(message)) return 'Email non confirmé'
  if (/failed to fetch|network/i.test(message)) return 'Problème de connexion au serveur'
  return message || 'Erreur de connexion'
}

// Charge le profil + rôle admin. Lève NOT_ADMIN_MESSAGE si le compte n'est pas admin actif.
const loadAdminProfile = async (authUserId) => {
  const { data: role, error: roleError } = await supabase.rpc('get_my_admin_role')
  if (roleError) throw roleError
  if (!role) throw new Error(NOT_ADMIN_MESSAGE)

  const { data: userData, error: userError } = await supabase
    .from('users')
    .select('*, country:country_id (*)')
    .eq('auth_id', authUserId)
    .single()
  if (userError) throw userError

  // Permissions pilotées par la base (admin.role_permissions) ; repli sur la table statique si l'appel échoue.
  let permissions = getPermissionsForRole(role)
  try {
    const { data: perms, error: permError } = await supabase.rpc('get_my_permissions')
    if (!permError && Array.isArray(perms)) permissions = perms
  } catch { /* repli statique */ }

  return { user: { ...userData, role }, role, permissions }
}

// Étape 2FA requise après le mot de passe ?  null = rien à faire.
// offerEnroll : proposer l'activation (ignorable) tant que l'obligation n'est pas en vigueur — à la connexion seulement.
const resolveMfa = async ({ offerEnroll }) => {
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (aal?.currentLevel === 'aal2') return null
  if (aal?.nextLevel === 'aal2') {
    const { data: f } = await supabase.auth.mfa.listFactors()
    return { step: 'challenge', factorId: f?.totp?.[0]?.id }
  }
  const { data: pol } = await supabase.rpc('mfa_policy')
  const enforced = !!pol?.enforced
  if (!enforced && !offerEnroll) return null
  return { step: 'enroll', enforced, enforceAfter: pol?.enforceAfter || null }
}

const emptyAuthState = {
  mfa: null,   // étape 2FA en cours : { step: 'challenge'|'enroll', factorId?, enforced?, enforceAfter? }
  user: null,
  session: null,
  role: null,
  isAuthenticated: false,
  permissions: [],
}

export const useAuthStore = create(
  persist(
    (set, get) => ({
      // State
      ...emptyAuthState,
      isLoading: false,
      error: null,

      // Actions
      login: async (email, password) => {
        set({ isLoading: true, error: null })

        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
          })

          if (error) throw error

          let profile
          try {
            profile = await loadAdminProfile(data.user.id)
          } catch (profileError) {
            // Compte valide mais pas admin : on ferme la session Supabase
            await supabase.auth.signOut()
            throw profileError
          }

          const mfa = await resolveMfa({ offerEnroll: true })
          if (mfa) {
            // Pas encore authentifié : l'écran de connexion affiche l'étape 2FA
            set({ mfa, session: data.session, isLoading: false })
            return { success: false, mfa: true }
          }

          set({
            user: profile.user,
            role: profile.role,
            session: data.session,
            isAuthenticated: true,
            permissions: profile.permissions,
            isLoading: false,
          })

          toast.success('Connexion réussie !')
          return { success: true }

        } catch (error) {
          console.error('Login error:', error)
          const message = formatAuthError(error)
          set({
            ...emptyAuthState,
            error: message,
            isLoading: false,
          })
          toast.error(message)
          return { success: false, error: message }
        }
      },

      // Appelé une fois la 2FA validée (ou ignorée quand elle n'est pas encore obligatoire)
      finishLogin: async () => {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('Session expirée')
        const profile = await loadAdminProfile(session.user.id)
        set({
          user: profile.user, role: profile.role, session, mfa: null,
          isAuthenticated: true, permissions: profile.permissions, isLoading: false,
        })
        toast.success('Connexion réussie !')
      },

      logout: async () => {
        set({ isLoading: true })

        try {
          const { error } = await supabase.auth.signOut()
          if (error) throw error

          set({ ...emptyAuthState, isLoading: false })
          toast.success('Déconnexion réussie')

        } catch (error) {
          console.error('Logout error:', error)
          set({ isLoading: false })
          toast.error('Erreur lors de la déconnexion')
        }
      },

      // Appelé au démarrage de l'app : valide la session et le rôle admin
      checkSession: async () => {
        set({ isLoading: true })

        try {
          const { data: { session }, error } = await supabase.auth.getSession()
          if (error) throw error

          if (!session) {
            set({ ...emptyAuthState, isLoading: false })
            return
          }

          try {
            const profile = await loadAdminProfile(session.user.id)
            const mfa = await resolveMfa({ offerEnroll: false })
            if (mfa) {
              set({ ...emptyAuthState, mfa, session, isLoading: false })
              return
            }
            set({
              user: profile.user,
              role: profile.role,
              session,
              isAuthenticated: true,
              permissions: profile.permissions,
              isLoading: false,
            })
          } catch (profileError) {
            if (profileError?.message === NOT_ADMIN_MESSAGE) {
              await supabase.auth.signOut()
            }
            throw profileError
          }

        } catch (error) {
          console.error('Session check error:', error)
          set({ ...emptyAuthState, isLoading: false })
        }
      },

      // Appelé par onAuthStateChange (déconnexion depuis un autre onglet, token expiré…)
      handleSignedOut: () => set({ ...emptyAuthState, isLoading: false }),

      handleTokenRefreshed: (session) => {
        if (session) set({ session })
      },

      updateUser: async (updates) => {
        set({ isLoading: true })

        try {
          const { data, error } = await supabase
            .from('users')
            .update(updates)
            .eq('id_user', get().user?.id_user)
            .select()
            .single()

          if (error) throw error

          set({
            user: { ...get().user, ...data },
            isLoading: false,
          })

          toast.success('Profil mis à jour')

        } catch (error) {
          console.error('Update error:', error)
          set({ isLoading: false })
          toast.error('Erreur lors de la mise à jour')
        }
      },

      resetPassword: async (email) => {
        set({ isLoading: true })

        try {
          const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/reset-password`,
          })

          if (error) throw error

          toast.success('Email de réinitialisation envoyé')
          set({ isLoading: false })

        } catch (error) {
          console.error('Reset password error:', error)
          set({ isLoading: false })
          toast.error('Erreur lors de l\'envoi')
        }
      },

      updatePassword: async (newPassword) => {
        set({ isLoading: true })

        try {
          const { error } = await supabase.auth.updateUser({
            password: newPassword,
          })

          if (error) throw error

          toast.success('Mot de passe mis à jour')
          set({ isLoading: false })

        } catch (error) {
          console.error('Update password error:', error)
          set({ isLoading: false })
          toast.error('Erreur lors de la mise à jour')
        }
      },

      clearError: () => set({ error: null }),

      // Recharge les permissions depuis la base (changement de matrice, retrait de rôle) sans reconnexion.
      refreshPermissions: async () => {
        if (!get().isAuthenticated) return
        try {
          const { data: perms, error } = await supabase.rpc('get_my_permissions')
          if (error || !Array.isArray(perms)) return
          const cur = get().permissions
          if (perms.length === cur.length && perms.every((p) => cur.includes(p))) return
          set({ permissions: perms })
        } catch { /* silencieux */ }
      },

      // Check permissions
      hasPermission: (permission) => {
        return get().permissions.includes(permission)
      },

      hasAnyPermission: (permissions) => {
        return permissions.some(p => get().permissions.includes(p))
      },

      hasAllPermissions: (permissions) => {
        return permissions.every(p => get().permissions.includes(p))
      },

      // Role check (rôle admin issu de admin.roles)
      isAdmin: () => {
        return ['ADMIN', 'SUPER_ADMIN'].includes(get().role)
      },

      isSuperAdmin: () => {
        return get().role === 'SUPER_ADMIN'
      },
    }),
    {
      name: 'handyra-auth-storage',
      storage: createJSONStorage(() => localStorage),
      // La session (tokens) est gérée par Supabase : on ne la duplique pas ici
      partialize: (state) => ({
        user: state.user,
        role: state.role,
        isAuthenticated: state.isAuthenticated,
        permissions: state.permissions,
      }),
    }
  )
)