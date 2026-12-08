import { useState, useRef } from 'react'
import { MessageSquare, Send, Loader2 } from 'lucide-react'
import { formatDateTime } from '../../../utils/docsFormatters'
import css from './StepThread.module.css'

const QUICK = [
  'Pouvez-vous préciser sur quel écran cela s’est produit ?',
  'Quel message exact s’affiche à l’écran ?',
  'Merci de refaire cette étape en suivant l’action indiquée, puis de nous dire ce que vous observez.',
]

/** Conversation équipe ⇄ testeur autour d'une étape. Le testeur est notifié par e-mail à chaque message. */
export default function StepThread({ messages, canReply, onSend, sending, position }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const ref = useRef(null)
  const grow = (el) => { if (!el) return; el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 180)}px` }
  const submit = async () => {
    const content = text.trim(); if (!content || sending) return
    try { await onSend(content); setText(''); setOpen(false) } catch { /* toast serveur */ }
  }
  const pick = (q) => { setText(q); setOpen(true); requestAnimationFrame(() => { ref.current?.focus(); grow(ref.current) }) }

  if (!messages.length && !canReply) return null
  return (
    <div className={css.thread} aria-label={`Conversation de l'étape ${position}`}>
      {messages.map((m) => (
        <div key={m.id} className={`${css.msg} ${m.authorKind === 'ADMIN' ? css.me : css.them}`}>
          <div className={css.bubble}>{m.content}</div>
          <span className={css.when}>{m.authorKind === 'ADMIN' ? 'Équipe' : 'Testeur'} · {formatDateTime(m.createdAt)}</span>
        </div>
      ))}
      {canReply && !open && (
        <div className={css.actions}>
          <button type="button" className={css.openBtn} onClick={() => { setOpen(true); requestAnimationFrame(() => ref.current?.focus()) }}>
            <MessageSquare size={14} />{messages.length ? 'Répondre' : 'Écrire au testeur'}
          </button>
          {!messages.length && QUICK.map((q) => <button key={q} type="button" className={css.chip} onClick={() => pick(q)}>{q.length > 44 ? `${q.slice(0, 42)}…` : q}</button>)}
        </div>
      )}
      {canReply && open && (
        <div className={css.composer}>
          <textarea ref={ref} className={css.input} rows={2} value={text} maxLength={3000} placeholder="Demander plus de détails ou guider le testeur…"
            aria-label={`Message pour l'étape ${position}`}
            onChange={(e) => { setText(e.target.value); grow(e.target) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit() } if (e.key === 'Escape' && !text) setOpen(false) }} />
          <div className={css.bar}>
            <span className={css.hint}>Le testeur sera notifié par e-mail · Ctrl+Entrée pour envoyer</span>
            <span className={css.btns}>
              <button type="button" className={css.cancel} onClick={() => { setOpen(false); setText('') }}>Annuler</button>
              <button type="button" className={css.send} disabled={!text.trim() || sending} onClick={submit}>
                {sending ? <Loader2 size={14} className={css.spin} /> : <Send size={14} />}Envoyer
              </button>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
