import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, LogOut } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/authStore'
import Button from '../../components/ui/Button'
import styles from './MfaStep.module.css'

/** Étape 2FA (TOTP) de la connexion : saisie du code, ou activation (QR code) pour un compte qui n'a pas encore de facteur. */
const MfaStep = () => {
  const navigate = useNavigate()
  const { mfa, finishLogin, logout } = useAuthStore()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [enroll, setEnroll] = useState(null)   // { factorId, qr, secret }
  const started = useRef(false)
  const inputRef = useRef(null)
  const enrolling = mfa?.step === 'enroll'

  useEffect(() => {
    if (!enrolling || started.current) return
    started.current = true
    ;(async () => {
      try {
        const { data: fl } = await supabase.auth.mfa.listFactors()
        for (const f of fl?.all || []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
        const { data, error: e } = await supabase.auth.mfa.enroll({ factorType: 'totp', issuer: 'Handyra Admin', friendlyName: `Handyra Admin ${Date.now()}` })
        if (e) throw e
        setEnroll({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri })
      } catch (e) { setError(e?.message || 'Activation impossible') }
    })()
  }, [enrolling])

  // Pas d'autofocus sur mobile (le clavier masque les instructions) ni pendant l'activation (lire d'abord) ; sinon sans faire défiler la page.
  useEffect(() => {
    if (enroll || window.matchMedia('(max-width: 900px), (pointer: coarse)').matches) return
    inputRef.current?.focus({ preventScroll: true })
  }, [enroll, mfa?.step])

  const verify = async (value) => {
    const factorId = enrolling ? enroll?.factorId : mfa?.factorId
    if (!factorId || value.length !== 6) return
    setBusy(true); setError('')
    try {
      const { error: e } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: value })
      if (e) throw e
      await finishLogin()
      navigate('/dashboard')
    } catch (e) {
      setError(/invalid|expired/i.test(e?.message || '') ? 'Code incorrect ou expiré. Réessayez avec le code actuel.' : (e?.message || 'Vérification impossible'))
      setCode('')
    } finally { setBusy(false) }
  }

  const onChange = (e) => {
    const v = e.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(v)
    if (v.length === 6) verify(v)
  }

  const copyKey = async () => { try { await navigator.clipboard.writeText(enroll.secret); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setError('Copie impossible : sélectionnez la clé manuellement') } }
  const skip = async () => { try { await finishLogin(); navigate('/dashboard') } catch (e) { setError(e?.message || 'Erreur') } }
  const deadline = mfa?.enforceAfter ? new Date(mfa.enforceAfter).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null

  return (
    <div className={styles.wrap}>
      <div className={styles.icon}><ShieldCheck size={22} /></div>
      <h2>{enrolling ? 'Activez la vérification en deux étapes' : 'Vérification en deux étapes'}</h2>

      {enrolling ? (
        <>
          <p className={styles.lead}>
            {mfa.enforced ? 'Elle est désormais obligatoire pour accéder au dashboard.' : `Elle deviendra obligatoire${deadline ? ` le ${deadline}` : ''}. Activez-la dès maintenant, cela prend une minute.`}
          </p>
          <ol className={styles.steps}>
            <li>Installez une application d'authentification (Google Authenticator, Authy, Microsoft Authenticator…).</li>
            <li>Sur ordinateur : scannez le QR code. <b>Sur ce téléphone</b> : touchez « Ouvrir dans mon application » ou copiez la clé.</li>
            <li>Entrez le code à 6 chiffres affiché.</li>
          </ol>
          {enroll ? (
            <div className={styles.qr}>
              <img src={enroll.qr} alt="QR code d'activation" />
              <code>{enroll.secret}</code>
              <div className={styles.row}>
                <a className={styles.btn} href={enroll.uri}>Ouvrir dans mon application</a>
                <button type="button" className={styles.btn} onClick={copyKey}>{copied ? 'Copié ✓' : 'Copier la clé'}</button>
              </div>
            </div>
          ) : <p className={styles.lead}>{error || 'Préparation…'}</p>}
        </>
      ) : (
        <p className={styles.lead}>Entrez le code à 6 chiffres affiché par votre application d'authentification.</p>
      )}

      <input ref={inputRef} className={styles.code} value={code} onChange={onChange} inputMode="numeric" autoComplete="one-time-code"
        placeholder="000000" maxLength={6} disabled={busy || (enrolling && !enroll)} aria-label="Code à 6 chiffres" />
      {error && enroll || (error && !enrolling) ? <p className={styles.err}>{error}</p> : null}

      <Button variant="primary" size="lg" fullWidth isLoading={busy} disabled={code.length !== 6} onClick={() => verify(code)}>
        {enrolling ? 'Activer et continuer' : 'Vérifier'}
      </Button>
      {enrolling && !mfa.enforced && <button type="button" className={styles.link} onClick={skip}>Plus tard</button>}
      <button type="button" className={styles.link} onClick={logout}><LogOut size={13} /> Utiliser un autre compte</button>
    </div>
  )
}

export default MfaStep
