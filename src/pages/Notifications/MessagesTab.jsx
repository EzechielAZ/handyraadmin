import { useEffect, useMemo, useRef, useState } from 'react'
import { Lock, RotateCcw } from 'lucide-react'
import { Button } from '../../components/ui'
import { useNotifTemplates, useNotifImages, useTemplateUpsert, useTemplateDelete } from '../../hooks/useNotifCenter'
import { useAuthStore } from '../../store/authStore'
import { PushPreview, Skeleton, ErrorBox } from './parts'
import { subLabel } from './notifConfig'
import s from './Notifications.module.css'

const AUD = [{ id: 'ALL', label: 'Tous' }, { id: 'CLIENT', label: 'Clients' }, { id: 'ARTISAN', label: 'Artisans' }]
const money = (n) => `${String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} F`

// Même règle que le serveur : une variable absente laisse le texte d'origine en place.
const render = (tpl, ex, orig) => (tpl || '').replace(/\{([a-z_]+)\}/g, (_, k) => {
  if (k === 'titre_original') return orig?.title || `{${k}}`
  if (k === 'message_original') return orig?.body || `{${k}}`
  if (k === 'montant') return ex.amount ? money(ex.amount) : `{${k}}`
  return ex[k] ?? `{${k}}`
})

const Editor = ({ item, image, canEdit }) => {
  const [aud, setAud] = useState('ALL')
  const tpl = item.templates.find((t) => t.audience === aud)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [active, setActive] = useState(true)
  const focus = useRef('body'); const refs = { title: useRef(null), body: useRef(null) }
  const save = useTemplateUpsert(); const del = useTemplateDelete()
  useEffect(() => { setTitle(tpl?.title || ''); setBody(tpl?.body || ''); setActive(tpl?.active ?? true) }, [item.subtype, aud, tpl?.id, tpl?.updatedAt]) // eslint-disable-line
  const ex = useMemo(() => Object.fromEntries(item.variables.map((v) => [v.key, v.example])), [item])
  const vars = useMemo(() => [...(ex.amount ? [{ key: 'montant' }] : []), ...item.variables.filter((v) => !/^(amount)$/.test(v.key)), { key: 'titre_original' }, { key: 'message_original' }], [item, ex])
  const insert = (k) => {
    const f = focus.current, el = refs[f].current, set = f === 'title' ? setTitle : setBody, val = f === 'title' ? title : body
    const a = el?.selectionStart ?? val.length, b = el?.selectionEnd ?? val.length
    set(val.slice(0, a) + `{${k}}` + val.slice(b)); requestAnimationFrame(() => el?.focus())
  }
  const valid = title.trim().length >= 2 && body.trim().length >= 2
  const pTitle = render(title || item.original?.title, ex, item.original), pBody = render(body || item.original?.body, ex, item.original)
  return (
    <div className={s.edit}>
      <div className={s.fields}>
        <div className={s.seg} role="group" aria-label="Audience">{AUD.map((a) => <button key={a.id} type="button" aria-pressed={aud === a.id} onClick={() => setAud(a.id)}>{a.label}</button>)}</div>
        {item.original && <div className={s.origBox}><span className={s.fieldsHead}>Texte actuel (dernier envoi)</span><b>{item.original.title}</b><span>{item.original.body}</span></div>}
        <label>Titre<input ref={refs.title} value={title} onChange={(e) => setTitle(e.target.value)} onFocus={() => { focus.current = 'title' }} maxLength={80} disabled={!canEdit} placeholder="Laisser vide pour garder le texte d'origine" /></label>
        <label>Message<textarea ref={refs.body} rows={3} value={body} onChange={(e) => setBody(e.target.value)} onFocus={() => { focus.current = 'body' }} maxLength={240} disabled={!canEdit} placeholder="Ex. {artisan_name} a accepté votre mission." /></label>
        {canEdit && <div><span className={s.fieldsHead}>Variables (cliquer pour insérer)</span>
          <div className={s.vars}>{vars.map((v) => <button key={v.key} type="button" className={s.chip} onClick={() => insert(v.key)} title={ex[v.key] ? `Exemple : ${ex[v.key]}` : ''}>{`{${v.key}}`}</button>)}</div></div>}
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={active} disabled={!canEdit} onChange={(e) => setActive(e.target.checked)} /> Modèle actif</label>
        {canEdit && (
          <div className={s.btnRow}>
            <Button variant="primary" isLoading={save.isPending} disabled={!valid}
              onClick={() => save.mutate({ p_subtype: item.subtype, p_audience: aud, p_title: title, p_body: body, p_active: active })}>Enregistrer</Button>
            {tpl && <Button variant="outline" icon={RotateCcw} isLoading={del.isPending} onClick={() => del.mutate({ p_id: tpl.id })}>Rétablir le texte d'origine</Button>}
          </div>)}
        <p className={s.note}>Si une variable n'est pas disponible pour une notification, le texte d'origine est envoyé à la place : aucune notification n'est perdue.</p>
      </div>
      <PushPreview image={image} title={pTitle} body={pBody} />
    </div>
  )
}

export default function MessagesTab() {
  const q = useNotifTemplates(true)
  const imgs = useNotifImages(true)
  const canEdit = useAuthStore((st) => st.permissions.includes('manage_notifications'))
  const [sel, setSel] = useState(null)
  if (q.isError) return <ErrorBox q={q} />
  if (!q.data) return <Skeleton h={360} />
  const list = q.data.filter((x) => !x.locked).sort((a, b) => b.used90 - a.used90)
  const item = list.find((x) => x.subtype === sel) || list[0]
  const image = imgs.data?.images.find((i) => i.subtype === item?.subtype && i.active)?.url
  return (
    <div className={s.msgGrid}>
      <aside className={s.msgList} aria-label="Types de notification">
        {list.map((x) => (
          <button key={x.subtype} type="button" className={`${s.msgItem} ${item?.subtype === x.subtype ? s.msgOn : ''}`} onClick={() => setSel(x.subtype)}>
            <span>{subLabel(x.subtype)}</span>
            {x.templates.length > 0 ? <i className={s.dotOn} title="Personnalisé" /> : <small>{x.used90}</small>}
          </button>))}
        <p className={s.note}><Lock size={11} /> Les notifications système (KYC) et les messages de chat ne sont pas modifiables.</p>
      </aside>
      <div className={s.panel}>{item && <Editor key={item.subtype} item={item} image={image} canEdit={canEdit} />}</div>
    </div>
  )
}
