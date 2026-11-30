import { useState, useEffect, useRef } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Camera, Check, Loader, ImagePlus, ChevronLeft, AlertTriangle, Link2Off } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { uploadImage } from '../Portal/api'
import p from '../Portal/Portal.module.css'
import s from './Onboard.module.css'

const rpc = async (fn, args) => { const { data, error } = await supabase.rpc(fn, args); if (error) throw new Error(error.message || 'Erreur réseau'); return data }
const DOCS = [['CIP', 'CIP'], ['CIN', 'CIN'], ['PASSPORT', 'Passeport']]
const STEPS = ['Vous', 'Votre métier', 'Vos pièces', 'Vérifier']

const Pick = ({ token, label, hint, url, onChange, capture, round }) => {
  const ref = useRef(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const go = async (file) => {
    if (!file) return
    setBusy(true); setErr('')
    try { const r = await uploadImage(token, file); onChange(r.url) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div>
      <div className={p.meta} style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text)' }}>{label}</div>
      <button type="button" className={`${s.pick} ${url ? s.has : ''} ${round ? s.sq : ''}`} onClick={() => ref.current?.click()}>
        {url ? <img src={url} alt={label} /> : <>{round ? <Camera size={26} /> : <ImagePlus size={26} />}<span>{hint}</span></>}
        {url && <span className={s.lbl}>Changer</span>}
        {busy && <span className={s.spin}><Loader size={22} className={p.spin} /></span>}
      </button>
      <input ref={ref} type="file" accept="image/*" capture={capture} hidden onChange={(e) => { go(e.target.files?.[0]); e.target.value = '' }} />
      {err && <div className={p.err} style={{ marginTop: -6 }}>{err}</div>}
    </div>
  )
}

export default function Onboard() {
  const { token } = useParams()
  const q = useQuery({ queryKey: ['onb', token], queryFn: () => rpc('onb_portal_open', { p_token: token }), retry: false, refetchOnWindowFocus: false })
  const [d, setD] = useState(null); const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [sent, setSent] = useState(false)
  useEffect(() => {
    if (q.data && !d) {
      const cats = q.data.categories || []; const cid = q.data.data.categoryId
      const parent = cats.find((c) => (c.children || []).some((k) => k.id === cid))
      setD({ ...q.data.data, trades: [], categoryId: cid || '', parentId: parent?.id || '', consent: !!q.data.data.consent })
    }
  }, [q.data])
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }))

  const shell = (children) => (
    <div className={p.root}><div className={p.top}>
      <div className={p.eyebrow}>Handyra · Inscription artisan</div><h1 className={p.h1}>{d?.fullName ? `Bonjour ${d.fullName.split(' ')[0]}` : 'Bienvenue'}</h1></div>
      <div className={p.wrap}>{children}</div></div>
  )
  if (q.isError) return <div className={p.root}><div className={p.wrap}><div className={s.big}><Link2Off size={40} style={{ color: 'var(--muted)' }} /><h2>Lien invalide</h2><p>Ce lien n'est plus valide. Contactez l'équipe Handyra pour en recevoir un nouveau.</p></div></div></div>
  if (!q.data || !d) return <div className={p.root}><div className={p.wrap} style={{ paddingTop: 80, textAlign: 'center' }}><Loader className={p.spin} /></div></div>

  const { stage, editable, changesRequested, categories } = q.data
  if (!editable || sent) {
    const M = {
      SUBMITTED: ['Dossier reçu', 'Merci ! Notre équipe vérifie votre dossier. Vous serez contacté très vite, il n\'y a rien d\'autre à faire.'],
      APPROVED: ['Dossier approuvé', 'Félicitations ! Téléchargez l\'application Handyra et créez votre compte avec le même numéro ou e-mail : votre profil sera activé automatiquement.'],
      ACTIVE: ['Compte activé', 'Votre compte artisan est actif. Ouvrez l\'application Handyra pour recevoir vos premières missions.'],
      REJECTED: ['Dossier non retenu', 'Votre dossier n\'a pas pu être retenu pour le moment. Notre équipe peut vous en dire plus si vous la contactez.'],
    }
    const [t, m] = M[sent ? 'SUBMITTED' : stage] || M.SUBMITTED
    return shell(<div className={s.big}><div className={s.tick}><Check size={30} /></div><h2>{t}</h2><p>{m}</p></div>)
  }

  const ok = [
    !!d.fullName?.trim() && !!d.phone?.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email || ''),
    !!d.categoryId && /^\d{14}$/.test(d.ifu || ''),
    !!d.idDocType && !!d.idDocFrontUrl && !!d.photoUrl,
    !!d.consent,
  ]
  const save = async (submit = false) => {
    setBusy(true); setErr('')
    try { await rpc('onb_portal_save', { p_token: token, p_data: { ...d, experienceYears: d.experienceYears === '' ? null : d.experienceYears }, p_submit: submit }); if (submit) setSent(true) }
    catch (e) { setErr(e.message); return false } finally { setBusy(false) }
    return true
  }
  const next = async () => { if (await save(false)) { setStep((x) => x + 1); window.scrollTo?.(0, 0); document.querySelector(`.${p.root}`)?.scrollTo?.(0, 0) } }

  return shell(
    <>
      {changesRequested && stage === 'CHANGES_REQUESTED' && <div className={p.banner}><AlertTriangle size={18} /><span><b>Corrections demandées :</b> {changesRequested}</span></div>}
      <div className={s.steps}>{STEPS.map((_, i) => <i key={i} className={i <= step ? s.on : ''} />)}</div>
      <div className={p.section} style={{ margin: '0 4px 10px' }}>{`Étape ${step + 1} sur ${STEPS.length} · ${STEPS[step]}`}</div>

      {step === 0 && <div className={p.card}>
        <label className={p.field}><span>Nom complet</span><input className={p.input} value={d.fullName || ''} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" /></label>
        <label className={p.field}><span>Téléphone (WhatsApp)</span><input className={p.input} inputMode="tel" value={d.phone || ''} onChange={(e) => set('phone', e.target.value)} placeholder="+229 …" autoComplete="tel" /></label>
        <label className={p.field}><span>E-mail (il servira à vous connecter)</span><input className={p.input} inputMode="email" value={d.email || ''} onChange={(e) => set('email', e.target.value)} autoComplete="email" /></label>
        <label className={p.field}><span>Ville</span><input className={p.input} value={d.city || ''} onChange={(e) => set('city', e.target.value)} /></label>
        <label className={p.field} style={{ marginBottom: 0 }}><span>Quartiers où vous travaillez</span><input className={p.input} value={d.zone || ''} onChange={(e) => set('zone', e.target.value)} /></label>
      </div>}

      {step === 1 && <div className={p.card}>
        <div className={p.meta} style={{ margin: '0 0 10px', fontWeight: 600, color: 'var(--text)' }}>Votre métier</div>
        <div className={s.chips}>{(categories || []).filter((c) => c.children?.length).map((c) => (
          <button type="button" key={c.id} className={`${s.chip} ${d.parentId === c.id ? s.on : ''}`} onClick={() => setD((x) => ({ ...x, parentId: c.id, categoryId: x.parentId === c.id ? x.categoryId : '' }))}>{c.name}</button>))}</div>
        {d.parentId && <>
          <div className={p.meta} style={{ margin: '0 0 10px', fontWeight: 600, color: 'var(--text)' }}>Votre spécialité</div>
          <div className={s.chips}>{(categories.find((c) => c.id === d.parentId)?.children || []).map((k) => (
            <button type="button" key={k.id} className={`${s.chip} ${d.categoryId === k.id ? s.on : ''}`} onClick={() => set('categoryId', k.id)}>{k.name}</button>))}</div>
        </>}
        <label className={p.field}><span>Numéro IFU (14 chiffres)</span><input className={p.input} inputMode="numeric" maxLength={14} value={d.ifu || ''} onChange={(e) => set('ifu', e.target.value.replace(/\D/g, '').slice(0, 14))} placeholder="00000000000000" /></label>
        <label className={p.field} style={{ marginBottom: 0 }}><span>Années d'expérience</span><input className={p.input} inputMode="numeric" value={d.experienceYears ?? ''} onChange={(e) => set('experienceYears', e.target.value.replace(/\D/g, ''))} /></label>
      </div>}

      {step === 2 && <div className={p.card}>
        <div className={p.meta} style={{ margin: '0 0 10px', fontWeight: 600, color: 'var(--text)' }}>Type de pièce d'identité</div>
        <div className={s.chips}>{DOCS.map(([v, l]) => <button type="button" key={v} className={`${s.chip} ${d.idDocType === v ? s.on : ''}`} onClick={() => set('idDocType', v)}>{l}</button>)}</div>
        <Pick token={token} label="Pièce · recto" hint="Photographier ou choisir" url={d.idDocFrontUrl} onChange={(u) => set('idDocFrontUrl', u)} />
        <Pick token={token} label="Pièce · verso (si elle en a un)" hint="Photographier ou choisir" url={d.idDocBackUrl} onChange={(u) => set('idDocBackUrl', u)} />
        <Pick token={token} label="Selfie en tenant votre pièce d'identité" hint="Prendre un selfie avec la pièce" url={d.photoUrl} onChange={(u) => set('photoUrl', u)} capture="user" round />
        <div className={p.meta}>Vos documents sont utilisés uniquement pour vérifier votre identité.</div>
      </div>}

      {step === 3 && <div className={p.card}>
        {[['Nom', d.fullName], ['Téléphone', d.phone], ['E-mail', d.email], ['Ville / zone', [d.city, d.zone].filter(Boolean).join(' · ')], ['Métier', (() => { const pr = (categories || []).find((c) => c.id === d.parentId); const k = pr?.children?.find((x) => x.id === d.categoryId); return k ? `${pr.name} › ${k.name}` : '' })()], ['IFU', d.ifu], ['Expérience', d.experienceYears ? `${d.experienceYears} an(s)` : ''], ['Pièce', DOCS.find((x) => x[0] === d.idDocType)?.[1]]]
          .map(([k, v]) => <div key={k} className={s.rec}><span>{k}</span><span>{v || '—'}</span></div>)}
        <label className={s.legal}><input type="checkbox" checked={!!d.consent} onChange={(e) => set('consent', e.target.checked)} />
          <span>Je certifie que ces informations sont exactes et j'accepte que Handyra les utilise pour vérifier mon identité et créer mon profil artisan.</span></label>
      </div>}

      {err && <div className={p.err}>{err}</div>}
      <div className={s.rowBtns}>
        {step > 0 && <button className={`${p.btn} ${p.ghost}`} disabled={busy} onClick={() => setStep(step - 1)}><ChevronLeft size={18} />Retour</button>}
        {step < 3
          ? <button className={p.btn} disabled={!ok[step] || busy} onClick={next}>{busy ? <Loader size={18} className={p.spin} /> : 'Continuer'}</button>
          : <button className={p.btn} disabled={!ok.every(Boolean) || busy} onClick={() => save(true)}>{busy ? <Loader size={18} className={p.spin} /> : 'Envoyer mon dossier'}</button>}
      </div>
    </>
  )
}
