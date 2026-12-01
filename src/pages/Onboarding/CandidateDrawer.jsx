import { useState, useEffect } from 'react'
import { Copy, MessageCircle, Mail, Check } from 'lucide-react'
import toast from 'react-hot-toast'
import { Input, Select, Button } from '../../components/ui'
import { DocsDrawer, ConfirmDialog } from '../../components/docs'
import { useCategories } from '../../hooks/useCategories'
import { useOnboardingCandidate, useOnboardingMutations, STAGE, ID_DOCS, onbLink } from '../../hooks/onboarding/useOnboarding'
import { formatDateShort } from '../../utils/docsFormatters'
import s from './Onboarding.module.css'

const EMPTY = { fullName: '', phone: '', email: '', city: '', zone: '', trades: [], categoryId: '', experienceYears: '', ifu: '', source: '', notes: '' }
const EVENT = { CREATED: 'Fiche créée', MOVED: 'Étape modifiée', OPENED: 'A ouvert le lien', SUBMITTED: 'Dossier soumis', APPROVE: 'Dossier approuvé', REJECT: 'Dossier refusé', CHANGES: 'Corrections demandées', ACTIVATED: 'Compte activé' }
const SOURCES = ['Terrain', 'Bouche-à-oreille', 'Réseaux sociaux', 'Partenaire', 'Candidature spontanée'].map((v) => ({ value: v, label: v }))

export const CandidateDrawer = ({ isOpen, onClose, id }) => {
  const q = useOnboardingCandidate(isOpen ? id : null)
  const m = useOnboardingMutations()
  const cats = useCategories().categories || []
  const [f, setF] = useState(EMPTY)
  const [ask, setAsk] = useState(null) // { decision, label }
  const [note, setNote] = useState('')
  const [copied, setCopied] = useState(false)
  const [pick, setPick] = useState(null)
  const c = id ? q.data : null

  useEffect(() => {
    setPick(null)
    if (!isOpen) return
    if (!id) { setF(EMPTY); return }
    if (c) setF({ fullName: c.full_name || '', phone: c.phone || '', email: c.email || '', city: c.city || '', zone: c.zone || '', trades: c.trades || [], categoryId: c.category_id || '', experienceYears: c.experience_years ?? '', ifu: c.ifu_number || '', source: c.source || '', notes: c.notes || '' })
  }, [isOpen, id, c?.id_candidate, c?.updated_at])

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const parents = cats.filter((x) => !x.parent_id)
  const subs = cats.filter((x) => x.parent_id)
  const parentId = subs.find((x) => x.id_category === f.categoryId)?.parent_id || null
  const shownParent = pick ?? parentId
  const link = c ? onbLink(c.invite_token) : ''
  const stage = c ? STAGE[c.stage] : null
  const reviewable = c && ['SUBMITTED', 'CHANGES_REQUESTED'].includes(c.stage)

  const save = async () => {
    if (!f.fullName.trim()) return toast.error('Le nom est obligatoire')
    const r = await m.upsert.mutateAsync({ id, data: { ...f, trades: [], experienceYears: f.experienceYears === '' ? null : Number(f.experienceYears) } })
    if (!id) m.move.mutate({ id: r.id, stage: 'LEAD' }) // no-op : garantit le journal ; la fiche reste « Repéré »
    onClose()
  }
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { toast.error('Copie impossible') } }
  const markSent = () => c && ['LEAD', 'CONTACTED'].includes(c.stage) && m.move.mutate({ id, stage: 'INVITED', note: 'Lien envoyé' })
  const msg = `Bonjour ${f.fullName.split(' ')[0] || ''}, voici votre lien pour finaliser votre inscription d'artisan sur Handyra (5 minutes, depuis votre téléphone) : ${link}`
  const wa = `https://wa.me/${(f.phone || '').replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`
  const mail = `mailto:${f.email}?subject=${encodeURIComponent('Votre inscription artisan Handyra')}&body=${encodeURIComponent(msg)}`

  const decide = async () => {
    await m.review.mutateAsync({ id, decision: ask.decision, note })
    setAsk(null); setNote('')
  }

  return (
    <>
      <DocsDrawer isOpen={isOpen} onClose={onClose} eyebrow="Onboarding" width="lg"
        title={id ? (c?.full_name || 'Candidat') : 'Nouveau candidat'}
        keyBadge={stage ? { label: stage.label } : undefined}
        saveLabel={id ? 'Enregistrer' : 'Ajouter le candidat'} saving={m.upsert.isPending} onSave={save}
        footerExtra={id ? <Button variant="ghost" size="sm" onClick={() => setAsk({ decision: 'DELETE' })}>Supprimer</Button> : undefined}>
        <div className={s.d}>
          {c?.stage === 'CHANGES_REQUESTED' && c.changes_requested && <div className={s.note}><b>Corrections demandées :</b> {c.changes_requested}</div>}
          {c?.stage === 'REJECTED' && c.decision_reason && <div className={s.note}><b>Motif du refus :</b> {c.decision_reason}</div>}
          {c?.appAccount && <div className={s.acct}>Un compte artisan existe déjà avec le même e-mail ou téléphone : <b>{c.appAccount.name}</b> · {c.appAccount.email || c.appAccount.phone}. Pour un nouveau candidat, utilisez un téléphone et un e-mail différents.</div>}

          {c && (
            <section className={s.sec}>
              <h3 className={s.secT}>Lien du dossier</h3>
              <div className={s.linkBox}><code>{link}</code>
                <Button variant="secondary" size="sm" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}</Button></div>
              <div className={s.actions}>
                <a href={wa} target="_blank" rel="noreferrer" onClick={markSent} style={{ textDecoration: 'none' }}><Button variant="secondary" size="sm" disabled={!f.phone}><MessageCircle size={14} /> WhatsApp</Button></a>
                <a href={mail} onClick={markSent} style={{ textDecoration: 'none' }}><Button variant="secondary" size="sm" disabled={!f.email}><Mail size={14} /> E-mail</Button></a>
              </div>
            </section>
          )}

          {c && (c.id_doc_front_url || c.photo_url) && (
            <section className={s.sec}>
              <h3 className={s.secT}>Dossier soumis{c.submitted_at ? ` · ${formatDateShort(c.submitted_at)}` : ''}</h3>
              <div className={s.docs}>
                {[['Photo', c.photo_url], [`${ID_DOCS.find((d) => d.value === c.id_doc_type)?.label || 'Pièce'} · recto`, c.id_doc_front_url], ['Verso', c.id_doc_back_url]].map(([l, u]) => (
                  u ? <a key={l} className={s.doc} href={u} target="_blank" rel="noreferrer"><img src={u} alt={l} /><span>{l}</span></a> : <div key={l} className={s.doc}>{l} : —</div>))}
              </div>
              <div className={s.sub} style={{ fontSize: 12, color: 'var(--text-3)' }}>Consentement : {c.consent ? 'accepté' : 'non donné'}</div>
            </section>
          )}

          {reviewable && (
            <section className={s.sec}>
              <h3 className={s.secT}>Décision</h3>
              <div className={s.actions}>
                <Button size="sm" onClick={() => setAsk({ decision: 'APPROVE' })}>Approuver</Button>
                <Button variant="secondary" size="sm" onClick={() => setAsk({ decision: 'CHANGES' })}>Demander des corrections</Button>
                <Button variant="secondary" size="sm" onClick={() => setAsk({ decision: 'REJECT' })}>Refuser</Button>
              </div>
            </section>
          )}
          {c?.stage === 'APPROVED' && (
            <section className={s.sec}>
              <h3 className={s.secT}>Activation</h3>
              <div className={s.sub} style={{ fontSize: 13, color: 'var(--text-2)' }}>Dossier approuvé, mais le compte artisan n'a pas pu être créé. Corrigez la cause (IFU, e-mail, catégorie…) puis relancez la création.</div>
              <div className={s.actions}><Button size="sm" loading={m.activate.isPending} onClick={() => m.activate.mutate({ id })}>Créer le compte artisan</Button></div>
            </section>
          )}

          <section className={s.sec}>
            <h3 className={s.secT}>Informations</h3>
            <Input label="Nom complet" required value={f.fullName} onChange={(e) => set('fullName', e.target.value)} />
            <div className={s.grid2}>
              <Input label="Téléphone (WhatsApp)" value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+229 …" />
              <Input label="E-mail" value={f.email} onChange={(e) => set('email', e.target.value)} />
              <Input label="Ville" value={f.city} onChange={(e) => set('city', e.target.value)} />
              <Input label="Zone / quartiers" value={f.zone} onChange={(e) => set('zone', e.target.value)} />
              <Input label="Années d'expérience" type="number" value={f.experienceYears} onChange={(e) => set('experienceYears', e.target.value)} />
              <Input label="Numéro IFU" value={f.ifu} onChange={(e) => set('ifu', e.target.value.replace(/\D/g, '').slice(0, 14))} hint="14 chiffres" />
              <Select label="Source" options={SOURCES} value={f.source || null} onChange={(v) => set('source', v || '')} clearable placeholder="—" />
            </div>
            <div className={s.grid2}>
              <Select label="Métier" options={parents.map((x) => ({ value: x.id_category, label: x.name }))} value={shownParent} searchable
                onChange={(v) => { setPick(v); if (v !== parentId) set('categoryId', '') }} placeholder="Choisir" />
              <Select label="Sous-catégorie" options={subs.filter((x) => x.parent_id === shownParent).map((x) => ({ value: x.id_category, label: x.name }))} value={f.categoryId || null}
                onChange={(v) => set('categoryId', v || '')} disabled={!shownParent} placeholder="Choisir" />
            </div>
            <div><div className={s.secT} style={{ marginBottom: 8 }}>Notes internes</div>
              <textarea className={s.ta} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></div>
          </section>

          {c?.events?.length > 0 && (
            <section className={s.sec}>
              <h3 className={s.secT}>Historique</h3>
              <ul className={s.tl}>{c.events.map((e, i) => (
                <li key={i}>{EVENT[e.kind] || e.kind}{e.to_stage && e.kind === 'MOVED' ? ` → ${STAGE[e.to_stage]?.label}` : ''}
                  <small>{formatDateShort(e.created_at)}{e.actor_name ? ` · ${e.actor_name}` : ''}{e.note ? ` · ${e.note}` : ''}</small></li>))}</ul>
            </section>
          )}
        </div>
      </DocsDrawer>

      <ConfirmDialog isOpen={ask?.decision === 'DELETE'} onClose={() => setAsk(null)} title="Supprimer ce candidat ?" description="La fiche disparaîtra du pipeline." confirmLabel="Supprimer"
        loading={m.remove.isPending} onConfirm={async () => { await m.remove.mutateAsync({ id }); setAsk(null); onClose() }} />
      <ConfirmDialog isOpen={!!ask && ask.decision !== 'DELETE'} onClose={() => { setAsk(null); setNote('') }} loading={m.review.isPending}
        variant={ask?.decision === 'REJECT' ? 'danger' : 'default'}
        title={ask?.decision === 'APPROVE' ? 'Approuver ce dossier ?' : ask?.decision === 'CHANGES' ? 'Demander des corrections' : 'Refuser ce dossier'}
        description={ask?.decision === 'APPROVE' ? 'Le compte artisan sera créé (profil, KYC validé) et un e-mail lui sera envoyé pour choisir son mot de passe.' : 'Le motif sera visible par le candidat sur son lien.'}
        confirmLabel={ask?.decision === 'APPROVE' ? 'Approuver' : 'Envoyer'}
        onConfirm={() => (ask?.decision === 'APPROVE' || note.trim()) ? decide() : toast.error('Un motif est requis')}>
        {ask && ask.decision !== 'APPROVE' && <textarea className={s.ta} placeholder="Motif (obligatoire)" value={note} onChange={(e) => setNote(e.target.value)} />}
      </ConfirmDialog>
    </>
  )
}
export default CandidateDrawer
