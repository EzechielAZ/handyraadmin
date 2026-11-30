import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { adminRpc } from '../../lib/adminRpc'
import { supabase } from '../../lib/supabase'
import { getAdminId } from '../../lib/admin'
import { useDocsQuery, useDocsMutation } from '../docs/useDocsQuery'

export const ONB_STAGES = [
  { id: 'LEAD',              label: 'Repéré',          tone: 'neutral', hint: 'Contact identifié, pas encore approché' },
  { id: 'CONTACTED',         label: 'Contacté',        tone: 'info',    hint: 'Premier échange effectué' },
  { id: 'INVITED',           label: 'Lien envoyé',     tone: 'info',    hint: 'Lien du dossier envoyé' },
  { id: 'IN_PROGRESS',       label: 'Dossier en cours', tone: 'warn',   hint: 'A ouvert le lien, dossier à compléter' },
  { id: 'SUBMITTED',         label: 'À vérifier',      tone: 'accent',  hint: 'Dossier soumis, en attente de décision' },
  { id: 'CHANGES_REQUESTED', label: 'Corrections',     tone: 'warn',    hint: 'Corrections demandées au candidat' },
  { id: 'APPROVED',          label: 'Approuvé',        tone: 'ok',      hint: 'Validé, en attente de compte dans l\'app' },
  { id: 'ACTIVE',            label: 'Activé',          tone: 'ok',      hint: 'Compte artisan activé' },
  { id: 'REJECTED',          label: 'Refusé',          tone: 'ko',      hint: 'Dossier refusé' },
]
export const STAGE = Object.fromEntries(ONB_STAGES.map((s) => [s.id, s]))
export const ID_DOCS = [
  { value: 'CIP', label: 'Carte d\'identité personnelle (CIP)' }, { value: 'CIN', label: 'Carte nationale d\'identité (CIN)' },
  { value: 'PASSPORT', label: 'Passeport' },
]
export const onbLink = (token) => `${import.meta.env.VITE_PORTAL_URL || window.location.origin}/onboard/${token}`

const KEY = ['onboarding']
export const useOnboardingList = (filters = {}) => {
  const q = useDocsQuery({
    queryKey: [...KEY, 'list', filters],
    queryFn: () => adminRpc('docs_onb_list', { p_search: filters.search || null, p_stage: filters.stage || null }),
  })
  return { items: q.data?.items || [], stats: q.data?.stats || {}, isLoading: q.isLoading, isFetching: q.isFetching, isError: q.isError, error: q.error, refetch: q.refetch }
}
export const useOnboardingCandidate = (id) =>
  useDocsQuery({ queryKey: [...KEY, 'get', id], queryFn: () => adminRpc('docs_onb_get', { p_id: id }), enabled: !!id })

export const useOnboardingMutations = () => {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: KEY })
  const upsert = useDocsMutation({ mutationFn: ({ id, data }) => adminRpc('docs_onb_upsert', { p_id: id || null, p_data: data }), onSuccess: (d, v) => { done(); toast.success(v.id ? 'Fiche enregistrée' : 'Candidat ajouté') } })
  const move = useDocsMutation({ mutationFn: ({ id, stage, note }) => adminRpc('docs_onb_move', { p_id: id, p_stage: stage, p_note: note || null }), onSuccess: done })
  // Crée le compte de connexion + profil + KYC validé, puis envoie l'e-mail de mot de passe (Edge Function)
  const provision = async (id) => {
    const adminId = await getAdminId()
    const { data, error } = await supabase.functions.invoke('onboarding-create-account', { body: { candidateId: id, adminId } })
    if (error || data?.error) {
      let msg = data?.error
      if (!msg && error?.context?.json) { try { msg = (await error.context.json())?.error } catch { /* ignore */ } }
      throw new Error(msg || error?.message || 'Création du compte impossible')
    }
    return data
  }
  const toastProvision = (d) => {
    if (d.result === 'EXISTS') toast('Un compte artisan existe déjà pour cet e-mail : vérifiez son KYC dans Artisans')
    else toast.success(d.emailSent ? 'Compte artisan créé · e-mail envoyé' : 'Compte créé · e-mail non envoyé (vérifiez Resend)')
  }
  const review = useDocsMutation({
    mutationFn: async ({ id, decision, note }) => {
      const r = await adminRpc('docs_onb_review', { p_id: id, p_decision: decision, p_note: note || null })
      if (decision !== 'APPROVE') return r
      try { return { ...r, provisioned: await provision(id) } } catch (e) { return { ...r, provisionError: e.message } }
    },
    onSuccess: (d, v) => {
      done()
      if (v.decision !== 'APPROVE') return toast.success(v.decision === 'CHANGES' ? 'Corrections demandées' : 'Dossier refusé')
      if (d.provisioned) toastProvision(d.provisioned)
      else toast.error(`Approuvé, mais le compte n'a pas été créé : ${d.provisionError}`, { duration: 7000 })
    },
  })
  const activate = useDocsMutation({ mutationFn: ({ id }) => provision(id), onSuccess: (d) => { done(); toastProvision(d) } })
  const remove = useDocsMutation({ mutationFn: ({ id }) => adminRpc('docs_onb_delete', { p_id: id }), onSuccess: () => { done(); toast.success('Candidat supprimé') } })
  return { upsert, move, review, activate, remove }
}
