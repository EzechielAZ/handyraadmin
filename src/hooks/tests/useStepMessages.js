import { useQueryClient } from '@tanstack/react-query'
import { adminRpc } from '../../lib/adminRpc'
import { useDocsQuery, useDocsMutation } from '../docs/useDocsQuery'
import { testsKeys } from './keys'
import { notifyTester } from './notify'

const key = (runId) => [...testsKeys.all(), 'step-messages', runId]

/** Conversation par étape d'un test : [{ id, position, authorKind: 'ADMIN'|'TESTER', content, createdAt, readAt }] */
export const useStepMessages = (runId, options = {}) => {
  const q = useDocsQuery({
    queryKey: key(runId),
    queryFn: () => adminRpc('docs_test_step_messages', { p_run_id: runId }),
    enabled: !!runId,
    staleTime: 0,
    refetchInterval: 45_000,
    ...options,
  })
  const messages = q.data || []
  const byStep = messages.reduce((acc, m) => { (acc[m.position] ||= []).push(m); return acc }, {})
  return { messages, byStep, isLoading: q.isLoading }
}

/** Envoie un message à l'étape, puis prévient le testeur par e-mail (l'échec d'e-mail n'annule pas le message). */
export const useStepMessageSend = (runId) => {
  const qc = useQueryClient()
  return useDocsMutation({
    mutationFn: async ({ position, content }) => {
      const r = await adminRpc('docs_test_step_message_send', { p_run_id: runId, p_position: position, p_content: content })
      await notifyTester({ kind: 'STEP', ref: r.id })
      return r
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(runId) }),
  })
}
