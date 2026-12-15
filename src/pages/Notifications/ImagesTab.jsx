import { useMemo, useState } from 'react'
import { Plus, ImageIcon, Pencil } from 'lucide-react'
import { Button, Modal } from '../../components/ui'
import { ImageUpload } from '../../components/ui/ImageUpload/ImageUpload'
import { useNotifImages, useImageUpsert, useImageActive } from '../../hooks/useNotifCenter'
import { useAuthStore } from '../../store/authStore'
import { LazyImg, PushPreview, Skeleton, ErrorBox } from './parts'
import { subLabel, TONES, TONE_LABEL } from './notifConfig'
import s from './Notifications.module.css'

const EMPTY = { id: null, code: '', label: '', url: '', alt: '', tone: 'INFO', subtype: '', active: true }
const slug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)

const Editor = ({ draft, subtypes, onClose }) => {
  const [f, setF] = useState(draft)
  const [pTitle, setPTitle] = useState(draft.label || '')
  const [pBody, setPBody] = useState('')
  const save = useImageUpsert()
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const isNew = !f.id
  const free = subtypes.filter((t) => !t.imageId || t.imageId === f.id)
  const code = isNew ? (f.code || slug(f.label)) : f.code
  const valid = f.url && f.label.trim().length >= 2 && (!isNew || /^[A-Z][A-Z0-9_]{2,39}$/.test(code))
  const submit = () => save.mutate({
    p_id: f.id, p_code: code, p_label: f.label, p_url: f.url, p_alt: f.alt, p_tone: f.tone, p_subtype: f.subtype || null, p_active: f.active,
  }, { onSuccess: onClose })
  return (
    <Modal isOpen onClose={onClose} title={isNew ? 'Nouvelle image' : 'Modifier l\'image'} size="lg"
      footer={<><Button variant="outline" onClick={onClose}>Annuler</Button>
        <Button variant="primary" isLoading={save.isPending} disabled={!valid} onClick={submit}>Enregistrer</Button></>}>
      <div className={s.edit}>
        <div className={s.fields}>
          <ImageUpload folder="notifications" label="Image" value={f.url} onChange={set('url')} hint="JPEG, PNG ou WebP · 5 Mo max · format 2:1 conseillé (ex. 1024 × 512)" />
          <label>Libellé<input value={f.label} onChange={set('label')} maxLength={80} placeholder="Ex. Paiement validé" /></label>
          <div className={s.two}>
            <label>Type de notification
              <select value={f.subtype} onChange={set('subtype')}>
                <option value="">Aucun (non utilisée automatiquement)</option>
                {free.map((t) => <option key={t.subtype} value={t.subtype}>{subLabel(t.subtype)}</option>)}
              </select>
            </label>
            <label>Tonalité
              <select value={f.tone} onChange={set('tone')}>{TONES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            </label>
          </div>
          <label>Texte alternatif<input value={f.alt} onChange={set('alt')} maxLength={160} placeholder="Description pour l'accessibilité" /></label>
          {isNew && <label>Code technique<input value={code} onChange={(e) => set('code')(slug(e.target.value))} placeholder="PAIEMENT_VALIDE" /></label>}
          <span className={s.fieldsHead}>Texte de l'aperçu (non enregistré)</span>
          <label>Titre<input value={pTitle} onChange={(e) => setPTitle(e.target.value)} maxLength={60} placeholder="Ex. Paiement validé" /></label>
          <label>Message<textarea rows={2} value={pBody} onChange={(e) => setPBody(e.target.value)} maxLength={160} placeholder="Ex. Votre paiement de 15 000 F a bien été reçu." /></label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={f.active} onChange={(e) => set('active')(e.target.checked)} /> Active (utilisée dans les push)
          </label>
        </div>
        <PushPreview image={f.url} title={pTitle || f.label} body={pBody} />
      </div>
    </Modal>
  )
}

export default function ImagesTab() {
  const q = useNotifImages(true)
  const toggle = useImageActive()
  const canEdit = useAuthStore((st) => st.permissions.includes('manage_notifications'))
  const [draft, setDraft] = useState(null)
  const todo = useMemo(() => (q.data?.subtypes || []).filter((t) => !t.hasActive && t.used90 > 0).sort((a, b) => b.used90 - a.used90), [q.data])
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <div className={s.grid}>{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} h={220} />)}</div>
  const { images, subtypes } = q.data
  return (
    <>
      {todo.length > 0 && (
        <div className={s.todo}>
          <span><b>{todo.length} type{todo.length > 1 ? 's' : ''} de notification utilisé{todo.length > 1 ? 's' : ''} sans image</b> ces 90 derniers jours :</span>
          {todo.map((t) => (
            <button key={t.subtype} type="button" className={s.chip} disabled={!canEdit}
              onClick={() => setDraft({ ...EMPTY, subtype: t.subtype, label: subLabel(t.subtype) })}>
              {subLabel(t.subtype)} <b>{t.used90}</b>
            </button>))}
        </div>)}
      <div className={s.grid}>
        {images.map((im) => (
          <article key={im.id} className={`${s.card} ${im.active ? '' : s.off}`}>
            <button type="button" className={s.pic} onClick={() => canEdit && setDraft({ ...EMPTY, ...im, alt: im.alt || '', subtype: im.subtype || '' })} aria-label={`Modifier ${im.label}`}>
              <LazyImg src={im.url} alt={im.alt || im.label} />
              <span className={`${s.toneTag} ${s['tn_' + im.tone]}`}>{TONE_LABEL[im.tone] || im.tone}</span>
            </button>
            <div className={s.cBody}>
              <span className={s.cTitle}>{im.label}</span>
              <span className={s.cSub}>{im.subtype ? subLabel(im.subtype) : 'Non liée à un type'}</span>
            </div>
            <div className={s.cFoot}>
              <button type="button" role="switch" aria-checked={im.active} aria-label={im.active ? 'Désactiver' : 'Activer'} className={s.sw}
                disabled={!canEdit || toggle.isPending} onClick={() => toggle.mutate({ p_id: im.id, p_active: !im.active })} />
              {canEdit && <button type="button" className={s.chip} onClick={() => setDraft({ ...EMPTY, ...im, alt: im.alt || '', subtype: im.subtype || '' })}><Pencil size={12} />Modifier</button>}
            </div>
          </article>))}
        {canEdit && <button type="button" className={s.add} onClick={() => setDraft({ ...EMPTY })}><Plus size={22} />Ajouter une image</button>}
        {!images.length && !canEdit && <div className={s.panel}><ImageIcon size={18} /> Aucune image.</div>}
      </div>
      {draft && <Editor draft={draft} subtypes={subtypes} onClose={() => setDraft(null)} />}
    </>
  )
}
