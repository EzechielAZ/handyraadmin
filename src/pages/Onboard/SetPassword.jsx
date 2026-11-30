import { useEffect, useState } from 'react'
import { Check, Loader, Eye, EyeOff, Link2Off } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import p from '../Portal/Portal.module.css'
import s from './Onboard.module.css'

/** Page publique : l'artisan choisit son mot de passe (lien de récupération Supabase envoyé par e-mail). */
export default function SetPassword() {
  const [ready, setReady] = useState(null) // null = vérification, true/false
  const [pwd, setPwd] = useState(''); const [pwd2, setPwd2] = useState('')
  const [show, setShow] = useState(false); const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(''); const [done, setDone] = useState(false)

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((ev, session) => { if (session && (ev === 'PASSWORD_RECOVERY' || ev === 'SIGNED_IN')) setReady(true) })
    supabase.auth.getSession().then(({ data }) => { if (data.session) setReady(true) })
    const t = setTimeout(() => setReady((r) => (r === null ? false : r)), 3000)
    return () => { sub.subscription.unsubscribe(); clearTimeout(t) }
  }, [])

  const valid = pwd.length >= 8 && pwd === pwd2
  const submit = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pwd })
    if (error) { setErr(error.message.includes('same') ? 'Choisissez un mot de passe différent de l\'ancien.' : 'Impossible d\'enregistrer le mot de passe. Réessayez.'); setBusy(false); return }
    await supabase.auth.signOut()
    setDone(true); setBusy(false)
  }

  const shell = (children) => (
    <div className={p.root}>
      <div className={p.top}><div className={p.eyebrow}>Handyra · Artisans</div><h1 className={p.h1}>Votre mot de passe</h1></div>
      <div className={p.wrap}>{children}</div>
    </div>
  )
  if (ready === null) return shell(<div style={{ textAlign: 'center', padding: 40 }}><Loader className={p.spin} /></div>)
  if (!ready) return shell(<div className={s.big}><Link2Off size={40} style={{ color: 'var(--muted)' }} /><h2>Lien expiré</h2><p>Ce lien n'est plus valide. Ouvrez l'application Handyra et utilisez « Mot de passe oublié » avec votre e-mail.</p></div>)
  if (done) return shell(<div className={s.big}><div className={s.tick}><Check size={30} /></div><h2>Mot de passe enregistré</h2><p>Ouvrez l'application Handyra et connectez-vous avec votre e-mail et ce mot de passe.</p></div>)
  return shell(
    <>
      <div className={p.card}>
        <label className={p.field}><span>Nouveau mot de passe (8 caractères minimum)</span>
          <div style={{ position: 'relative' }}>
            <input className={p.input} type={show ? 'text' : 'password'} value={pwd} onChange={(e) => setPwd(e.target.value)} autoComplete="new-password" />
            <button type="button" onClick={() => setShow(!show)} aria-label="Afficher" style={{ position: 'absolute', right: 10, top: 12, background: 'none', border: 0, color: 'var(--muted)' }}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </div></label>
        <label className={p.field} style={{ marginBottom: 0 }}><span>Confirmer le mot de passe</span>
          <input className={p.input} type={show ? 'text' : 'password'} value={pwd2} onChange={(e) => setPwd2(e.target.value)} autoComplete="new-password" /></label>
        {pwd2 && pwd !== pwd2 && <div className={p.err} style={{ marginTop: 10 }}>Les deux mots de passe ne correspondent pas.</div>}
      </div>
      {err && <div className={p.err}>{err}</div>}
      <button className={p.btn} disabled={!valid || busy} onClick={submit}>{busy ? <Loader size={18} className={p.spin} /> : 'Enregistrer mon mot de passe'}</button>
    </>
  )
}
