import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Routes, Route, useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Wallet, ClipboardList, MessageSquare, Plus, ChevronRight, ChevronLeft, Check, X, Ban, Play, AlertTriangle, Loader, Bug, Palette, Lightbulb, HelpCircle, Link2Off, Download, ShieldCheck, ListChecks, MousePointerClick, Bell, Send, Flag, Clock, ImagePlus, XCircle, Star, Lock } from 'lucide-react'
import Markdown from '../../components/docs/Markdown/Markdown'
import { parseSim, simLabel } from '../../lib/simActions'
import { portal, detectDevice, detectDeviceAsync, uploadImage } from './api'
import s from './Portal.module.css'

const ST = { ASSIGNED: 'À faire', IN_PROGRESS: 'En cours', PASSED: 'Réussi', FAILED: 'Échec', BLOCKED: 'Bloqué', SKIPPED: 'Ignoré',
  NEW: 'Reçu', NEED_INFO: 'Précisions demandées', CONFIRMED: 'Confirmé', REJECTED: 'Non retenu' }
const TYPES = [['BUG', 'Bug', Bug], ['UX', 'Confort', Palette], ['SUGGESTION', 'Idée', Lightbulb], ['QUESTION', 'Question', HelpCircle]]
const SEVS = [['MINOR', 'Mineur'], ['MAJOR', 'Gênant'], ['CRITICAL', 'Bloquant']]
const done = (st) => ['PASSED', 'FAILED', 'BLOCKED', 'SKIPPED'].includes(st)
const RUN_ICON = { PASSED: Check, FAILED: X, BLOCKED: Ban, IN_PROGRESS: Loader, SKIPPED: Check }
const Ring = ({ pct }) => (
  <svg className={s.ring} viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" fill="none" stroke="#ffffff33" strokeWidth="8" />
    <circle cx="40" cy="40" r="34" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeDasharray={`${pct * 2.136} 999`} transform="rotate(-90 40 40)" />
    <text x="40" y="46" textAnchor="middle" fontSize="20" fontWeight="700" fill="#fff">{pct}%</text></svg>
)
const Pill = ({ v, dot }) => <span className={`${s.pill} ${s[v] || ''}`}>{dot && <i className={s.pdot} />}{ST[v] || v}</span>

const Sk = ({ w = '100%', h = 14, r }) => <span className={s.sk} style={{ width: w, height: h, borderRadius: r }} />
const SkRow = () => (
  <div className={s.card}><div className={s.row}><span className={s.sk} style={{ width: 40, height: 40, borderRadius: 12, flex: '0 0 40px' }} />
    <div className={s.grow}><Sk w="70%" h={16} /><div style={{ height: 8 }} /><Sk w="45%" h={12} /></div></div></div>
)
const SkList = ({ hero }) => (<>{hero && <span className={`${s.sk} ${s.heroSk}`} />}<SkRow /><SkRow /><SkRow /></>)
const SkRun = () => (<>
  <div className={s.card}><Sk w="55%" h={16} /><div style={{ height: 10 }} /><Sk h={12} /><div style={{ height: 6 }} /><Sk w="80%" h={12} /></div>
  {[1, 2].map((i) => <div key={i} className={s.step}><span className={s.sk} style={{ width: 28, height: 28, borderRadius: 14, flex: '0 0 28px' }} />
    <div className={s.grow}><Sk w="85%" h={16} /><div style={{ height: 12 }} /><Sk h={44} r={10} /><div style={{ height: 12 }} /><Sk h={56} r={14} /></div></div>)}
</>)
const haptic = () => { try { navigator.vibrate?.(8) } catch { /* ignore */ } }
const Err = ({ e }) => (e ? <p className={s.err}>{e.message}</p> : null)

function Shell({ token, children, title, eyebrow, back, dock }) {
  const nav = useNavigate(); const { pathname } = useLocation()
  const [scrolled, setScrolled] = useState(false)
  const base = `/join/${token}`
  const tab = pathname.includes('/retours') ? 'r' : pathname.includes('/signaler') ? 's' : 'h'
  return (
    <div className={`${s.root} ${dock ? s.hasDock : ''}`} onScroll={(e) => { const v = e.currentTarget.scrollTop > 48; if (v !== scrolled) setScrolled(v) }}>
      <header className={`${s.hdr} ${back ? '' : s.hdrBare} ${scrolled ? s.hdrOn : ''}`}>
        <div className={s.hdrIn}>
          {back ? <button className={s.back} onClick={() => nav(back)} aria-label="Retour"><ChevronLeft size={22} />Retour</button> : <span className={s.backSp} />}
          <span className={s.hdrTitle}>{typeof title === 'string' ? title : ''}</span>
          <span className={s.backSp} />
        </div>
      </header>
      <div className={`${s.top} ${back ? '' : s.topBare}`}>
        <div className={s.eyebrow}>{eyebrow}</div>
        <h1 className={s.h1}>{title}</h1>
      </div>
      <div className={s.wrap}>{children}</div>
      {dock ? <div className={s.dock}><div className={s.dockIn}>{dock}</div></div> : (
        <nav className={s.nav}><div className={s.navIn}>
          <button className={tab === 'h' ? s.on : ''} onClick={() => nav(base)}><ClipboardList size={22} />Mes tests</button>
          <button className={s.fab} aria-label="Signaler un problème" onClick={() => nav(`${base}/signaler`)}><Plus size={28} /></button>
          <button className={tab === 'r' ? s.on : ''} onClick={() => nav(`${base}/retours`)}><MessageSquare size={22} />Mes retours</button>
        </div></nav>
      )}
    </div>
  )
}

function Toast({ t, onClose }) {
  if (!t) return null
  return (
    <div className={`${s.toast} ${t.ok ? s.toastOk : ''}`} role="status">
      {t.ok ? <Check size={18} /> : <AlertTriangle size={18} />}<span className={s.grow}>{t.msg}</span>
      {t.action && <button className={s.toastBtn} onClick={() => { t.action.fn(); onClose() }}>{t.action.label}</button>}
    </div>
  )
}
const useToast = () => {
  const [t, setT] = useState(null)
  const show = (e, opts = {}) => { setT({ msg: e?.message || String(e), ...opts }); clearTimeout(window.__tt); window.__tt = setTimeout(() => setT(null), opts.action ? 6000 : 3500) }
  return [t, show, () => setT(null)]
}

const useHome = (token) => useQuery({
  queryKey: ['portal', token], queryFn: async () => portal.open(token, await detectDeviceAsync()), retry: false, refetchOnWindowFocus: true,
})

function Gate({ token, q, skeleton, children }) {
  if (q.isLoading) return <Shell token={token} eyebrow={<Sk w={120} h={12} />} title={<Sk w={220} h={28} />}>{skeleton}</Shell>
  if (q.isError) {
    const e = q.error || {}
    const bad = e.code === '28000' || /lien invalide/i.test(e.message || '')
    return (
      <div className={s.root}><div className={s.wrap}><div className={s.empty}><Link2Off size={40} />
        <h2>{bad ? 'Lien invalide' : 'Connexion impossible'}</h2>
        <p>{bad ? 'Ce lien n\'est plus valide. Demandez-en un nouveau à l\'équipe Handyra.' : 'Vérifiez votre connexion Internet puis réessayez.'}</p>
        {!bad && <button className={s.btn} onClick={() => q.refetch?.()}>Réessayer</button>}
        {!bad && e.message && <p style={{ fontSize: 12, opacity: 0.6 }}>{e.message}</p>}
      </div></div></div>
    )
  }
  return children(q.data)
}

function Profile({ token, data }) {
  const qc = useQueryClient()
  const [name, setName] = useState(data.tester.fullName || '')
  const [model, setModel] = useState(data.tester.deviceModel || '')
  const known = !!data.tester.deviceModel
  const m = useMutation({
    mutationFn: async () => portal.open(token, { ...(await detectDeviceAsync()), fullName: name, deviceModel: model || null }),
    onSuccess: (r) => qc.setQueryData(['portal', token], r),
  })
  return (
    <div className={s.card}>
      <div className={s.title}>Bienvenue 👋</div>
      <p className={s.meta}>Dites-nous qui vous êtes : nous détectons votre téléphone automatiquement pour reproduire les bugs.</p>
      <label className={s.field}><span>Votre nom</span><input className={s.input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
      {known
        ? <p className={s.meta}>Téléphone détecté : <b>{data.tester.deviceModel}</b></p>
        : <label className={s.field}><span>Modèle du téléphone</span><input className={s.input} value={model} placeholder="ex. Tecno Spark 10" onChange={(e) => setModel(e.target.value)} /></label>}
      <button className={s.btn} disabled={!name.trim() || m.isPending} onClick={() => m.mutate()}>Continuer</button>
      <Err e={m.error} />
    </div>
  )
}

function RunCard({ r, onClick, locked, onLocked, unread = 0 }) {
  const I = locked ? Lock : (RUN_ICON[r.status] || ClipboardList)
  return (
    <div className={`${s.card} ${locked ? s.locked : s.tap}`} onClick={locked ? onLocked : onClick} aria-disabled={locked || undefined}>
      <div className={s.row}>
        <div className={`${s.ico} ${s[r.status] || ''}`}><I size={20} /></div>
        <div className={s.grow}><div className={s.title}>{r.title}</div>
          <div className={s.meta}>{r.module || r.code}{r.minutes ? ` · ~${r.minutes} min` : ''}{r.stepsTotal ? ` · ${r.stepsDone}/${r.stepsTotal} étapes` : ''}{locked ? ' · Terminez le test précédent' : ''}</div>
          {unread > 0 && !locked && <div className={s.newMsg}><MessageSquare size={13} />{unread > 1 ? `${unread} nouveaux messages de l'équipe` : 'Nouveau message de l\'équipe'}</div>}</div>
        {locked ? null : done(r.status) || r.status === 'IN_PROGRESS' ? <Pill v={r.status} /> : <ChevronRight size={20} className={s.chev} />}
      </div>
    </div>
  )
}

// ── Avis général : après 3 scénarios, puis tous les 3, et à la fin ──────────
const FB_STEP = 3
const feedbackDue = (d, fin, total) => {
  if (!total || d.campaign.status !== 'ACTIVE') return null
  const given = d.feedbacks || []
  if (fin === total) return given.some((f) => f.kind === 'FINAL') ? null : 'FINAL'
  const last = Math.max(0, ...given.map((f) => f.doneCount))
  return fin >= FB_STEP && fin >= last + FB_STEP ? 'INTERMEDIATE' : null
}

function FeedbackPrompt({ token, kind, fin, onSent }) {
  const dismissKey = `handyra-fb-dismiss:${token}:${kind}:${fin}`
  const [hidden, setHidden] = useState(() => { try { return !!sessionStorage.getItem(dismissKey) } catch { return false } })
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ rating: 0, liked: '', improve: '', suggestions: '' })
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const m = useMutation({ mutationFn: () => portal.feedback(token, { kind, done: fin, ...f }), onSuccess: () => { setOpen(false); onSent() } })
  const final = kind === 'FINAL'
  if (hidden && !open) return null
  const later = () => { try { sessionStorage.setItem(dismissKey, '1') } catch { /* ignore */ } setHidden(true) }
  return (
    <>
      {!open && (
        <div className={s.fbCard}>
          <div className={s.fbIcon}><Star size={20} /></div>
          <div className={s.grow}>
            <b>{final ? 'Bravo, vous avez tout terminé pour le moment !' : `Déjà ${fin} tests terminés`}</b>
            <p>{final ? 'Dites-nous ce que vous pensez de Handyra dans l\'ensemble. Nous vous préviendrons si de nouveaux scénarios adaptés à votre profil sont ajoutés.' : 'Un avis rapide sur ce que vous avez vu jusqu\'ici ? Cela prend 1 minute.'}</p>
            <div className={s.fbActions}>
              <button className={s.fbGo} onClick={() => setOpen(true)}>Donner mon avis</button>
              <button className={s.fbLater} onClick={later}>Plus tard</button>
            </div>
          </div>
        </div>
      )}
      {open && createPortal(
        <div className={`${s.root} ${s.sheetBg}`} onClick={() => !m.isPending && setOpen(false)}>
          <div className={s.sheet} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Votre avis">
            <div className={s.sheetGrip} />
            <h2 className={s.sheetTitle}>{final ? 'Votre avis général' : 'Votre avis jusqu\'ici'}</h2>
            <div className={s.rateRow} role="radiogroup" aria-label="Note">
              {[1, 2, 3, 4, 5].map((i) => (
                <button key={i} type="button" role="radio" aria-checked={f.rating === i} aria-label={`${i} sur 5`} className={s.rateBtn} onClick={() => { haptic(); set('rating', i) }}>
                  <Star size={34} fill={i <= f.rating ? '#F59E0B' : 'none'} color={i <= f.rating ? '#F59E0B' : '#B6C0CC'} />
                </button>
              ))}
            </div>
            <label className={s.field}><span>Ce qui vous a plu</span><textarea className={s.input} rows={2} value={f.liked} onChange={(e) => set('liked', e.target.value)} placeholder="Facilité, rapidité, design…" /></label>
            <label className={s.field}><span>Ce qui vous a gêné</span><textarea className={s.input} rows={2} value={f.improve} onChange={(e) => set('improve', e.target.value)} placeholder="Ce qui est confus, lent, manquant…" /></label>
            <label className={s.field}><span>Vos suggestions</span><textarea className={s.input} rows={2} value={f.suggestions} onChange={(e) => set('suggestions', e.target.value)} placeholder="Une idée pour améliorer l'application" /></label>
            <Err e={m.error} />
            <button className={s.btn} disabled={!f.rating || m.isPending} onClick={() => m.mutate()}>{m.isPending ? 'Envoi…' : 'Envoyer mon avis'}</button>
            <button className={`${s.btn} ${s.ghost}`} style={{ marginTop: 8 }} disabled={m.isPending} onClick={() => setOpen(false)}>Annuler</button>
          </div>
        </div>, document.body)}
    </>
  )
}

function Home({ token }) {
  const nav = useNavigate(); const q = useHome(token); const qc = useQueryClient(); const [toast, showToast, closeToast] = useToast()
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('relances') !== 'off') return
    portal.remindersOff(token).then(() => showToast('C\'est noté : vous ne recevrez plus de rappels.', { ok: true })).catch(showToast)
    window.history.replaceState(null, '', window.location.pathname)
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Gate token={token} q={q} skeleton={<SkList hero />}>{(d) => {
      const total = d.runs.length; const fin = d.runs.filter((r) => done(r.status)).length
      const pct = total ? Math.round((fin / total) * 100) : 0
      const next = d.runs.find((r) => !done(r.status)); const active = d.campaign.status === 'ACTIVE'
      const need = d.findings.filter((f) => f.needsReply).length
      const todo = d.runs.filter((r) => !done(r.status)); const finished = d.runs.filter((r) => done(r.status))
      const go = (id) => nav(`/join/${token}/test/${id}`)
      return (
        <Shell token={token} eyebrow={d.campaign.name} title={d.tester.fullName ? `Bonjour ${d.tester.fullName.split(' ')[0]}` : 'Mes tests'}>
          {(!d.tester.fullName || !d.tester.deviceModel) && <Profile token={token} data={d} />}
          {!active && <div className={s.banner}><AlertTriangle size={18} />{d.campaign.status === 'DRAFT' ? 'La campagne n\'a pas encore démarré.' : d.campaign.status === 'PAUSED' ? 'La campagne est en pause.' : 'La campagne est terminée. Merci pour votre aide !'}</div>}
          {need > 0 && <div className={`${s.banner} ${s.tap}`} onClick={() => nav(`/join/${token}/retours`)}><MessageSquare size={18} />{need} signalement{need > 1 ? 's' : ''} attend{need > 1 ? 'ent' : ''} votre réponse</div>}
          <div className={s.hero}>
            <div className={s.row}>
              <div className={s.grow}><div className={s.meta}>Votre progression</div>
                <div className={s.big}>{fin} / {total}</div><div className={s.meta}>tests terminés{d.campaign.appBuild ? ` · v${d.campaign.appBuild}` : ''}</div></div>
              <Ring pct={pct} />
            </div>
            {next && active && <button className={s.heroBtn} onClick={() => go(next.id)}><Play size={18} />{fin ? 'Continuer' : 'Commencer les tests'}</button>}
          </div>
          {total > 0 && fin === total && active && <div className={s.doneNote}><Check size={18} /><span>Vous avez tout terminé <b>pour le moment</b>. Si de nouveaux scénarios adaptés à votre profil sont ajoutés, nous vous préviendrons par e-mail.</span></div>}
          {total === 0 && <div className={s.empty}><ClipboardList size={40} /><h2>Aucun test pour le moment</h2><p>Vos tests apparaîtront ici dès leur attribution.</p></div>}
          {(() => { const due = feedbackDue(d, fin, total); return due && <FeedbackPrompt key={`${due}${fin}`} token={token} kind={due} fin={fin} onSent={() => { qc.invalidateQueries({ queryKey: ['portal', token] }); showToast('Merci pour votre avis !') }} /> })()}
          {!d.runs.some((r) => r.status === 'PASSED') && <AppDownload releases={d.releases} />}
          <Toast t={toast} onClose={closeToast} />
          {todo.length > 0 && <div className={s.section}>À faire · {todo.length}</div>}
          {todo.map((r, i) => <RunCard key={r.id} r={r} unread={d.stepUnread?.[r.id] || 0} onClick={() => go(r.id)} locked={i > 0} onLocked={() => showToast('Terminez d\'abord le test précédent pour débloquer celui-ci.')} />)}
          {finished.length > 0 && <div className={s.section}>Terminés · {finished.length}</div>}
          {finished.map((r) => <RunCard key={r.id} r={r} unread={d.stepUnread?.[r.id] || 0} onClick={() => go(r.id)} />)}
        </Shell>
      )
    }}</Gate>
  )
}

// ── Avis de sécurité : scénarios de paiement ────────────────────────────────
const PAY_RE = /paiement|payment|payer|recharge|portefeuille|wallet|mobile\s*money|momo|retrait|abonnement|transaction/i
const isPaymentScenario = (sc) => PAY_RE.test([sc.code, sc.title, sc.summary, sc.testDataMd].filter(Boolean).join(' '))

function PaymentNotice({ token, runId, sc }) {
  const key = `handyra-pay-ok:${token}:${runId}`
  const [ok, setOk] = useState(() => { try { return !!localStorage.getItem(key) } catch { return false } })
  if (ok || !isPaymentScenario(sc)) return null
  const accept = () => { try { localStorage.setItem(key, '1') } catch { /* ignore */ } setOk(true) }
  return createPortal(
    <div className={`${s.root} ${s.sheetBg} ${s.centerBg}`} role="dialog" aria-modal="true" aria-label="Test de paiement">
      <div className={s.payBox}>
        <div className={s.payIcon}><Wallet size={28} /></div>
        <h2>Aucun paiement réel</h2>
        <p>Ce test concerne un <b>paiement</b>, mais vous ne dépenserez <b>jamais</b> votre propre argent.</p>
        <ul>
          <li>Ne saisissez <b>ni votre numéro</b>, ni votre argent, ni vos codes.</li>
          <li>Utilisez uniquement le <b>numéro de test</b> indiqué dans les « Données de test » de ce scénario.</li>
          <li>Aucun prélèvement ne sera effectué.</li>
        </ul>
        <button className={s.btn} onClick={accept}><ShieldCheck size={18} />J'ai compris</button>
      </div>
    </div>, document.body)
}

// Bouton « Simuler » : déclenche l'action de la contrepartie (artisan) côté serveur, résultat dans une fenêtre
function SimButton({ token, runId, position, action }) {
  const [state, setState] = useState('idle')
  const [res, setRes] = useState(null)
  const go = async () => {
    haptic(); setState('busy')
    try {
      const r = await portal.simulate(token, runId, position)
      if (r?.ok) { setState('done'); setRes({ ok: true, text: r.message }) } else { setState('idle'); setRes({ ok: false, text: r?.error || 'Action impossible' }) }
    } catch (e) { setState('idle'); setRes({ ok: false, text: e?.message || 'Connexion impossible' }) }
  }
  return (
    <>
      <button className={`${s.simBtn} ${state === 'done' ? s.simDone : ''}`} onClick={go} disabled={state === 'busy'}>
        {state === 'busy' ? <Loader size={18} className={s.spin} /> : state === 'done' ? <Check size={18} /> : <Play size={18} />}
        {state === 'done' ? 'Fait' : `Simuler : ${simLabel(action).toLowerCase()}`}
      </button>
      {res && createPortal(
        <div className={`${s.root} ${s.sheetBg} ${s.centerBg}`} role="dialog" aria-modal="true" onClick={() => setRes(null)}>
          <div className={s.payBox} onClick={(e) => e.stopPropagation()}>
            <div className={s.payIcon} style={res.ok ? undefined : { background: 'var(--warnb)', color: 'var(--warn)' }}>
              {res.ok ? <Check size={30} /> : <AlertTriangle size={28} />}
            </div>
            <h2>{res.ok ? 'C\'est fait' : 'Action impossible'}</h2>
            <p>{res.text}</p>
            {res.ok && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Ouvrez l'application Handyra pour voir le changement, puis revenez ici.</p>}
            <button className={s.btn} onClick={() => setRes(null)}>{res.ok ? 'Compris' : 'Fermer'}</button>
          </div>
        </div>, document.body)}
    </>
  )
}

function StepChat({ messages, canReply, onSend, busy }) {
  const [open, setOpen] = useState(false); const [text, setText] = useState(''); const ref = useRef(null)
  const hasTeam = messages.some((m) => m.authorKind === 'ADMIN')
  if (!messages.length) return null
  const send = async () => { const c = text.trim(); if (!c || busy) return; try { await onSend(c); setText(''); setOpen(false) } catch { /* erreur affichée par le parent */ } }
  return (
    <div className={s.chat}>
      <div className={s.label}>Échange avec l'équipe</div>
      {messages.map((m) => (
        <div key={m.id} className={`${s.bub} ${m.authorKind === 'ADMIN' ? s.team : s.mine}`}>
          <div className={s.bubTxt}>{m.content}</div>
          <span className={s.bubWho}>{m.authorKind === 'ADMIN' ? 'Équipe Handyra' : 'Vous'}</span>
        </div>
      ))}
      {canReply && hasTeam && !open && <button className={s.linkBtn} onClick={() => { setOpen(true); setTimeout(() => ref.current?.focus(), 30) }}><Send size={16} />Répondre à l'équipe</button>}
      {canReply && hasTeam && open && (
        <div className={s.chatForm}>
          <textarea ref={ref} className={s.input} style={{ minHeight: 84 }} maxLength={3000} placeholder="Votre réponse…" value={text} onChange={(e) => setText(e.target.value)} />
          <div className={s.chatBtns}>
            <button className={`${s.btn} ${s.ghost}`} style={{ minHeight: 46 }} onClick={() => { setOpen(false); setText('') }}>Annuler</button>
            <button className={s.btn} style={{ minHeight: 46 }} disabled={!text.trim() || busy} onClick={send}>{busy ? <Loader size={18} className={s.spin} /> : <Send size={18} />}Envoyer</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Run({ token }) {
  const { runId } = useParams(); const nav = useNavigate(); const qc = useQueryClient()
  const q = useQuery({ queryKey: ['portal', token, 'run', runId], queryFn: () => portal.runGet(token, runId), retry: false })
  const [steps, setSteps] = useState(null); const [note, setNote] = useState('')
  const [busy, setBusy] = useState({}); const [finishing, setFinishing] = useState(false); const [bulk, setBulk] = useState(false)
  const [toast, showToast, closeToast] = useToast()
  const home = useHome(token)
  useEffect(() => { if (q.data) { setSteps(q.data.steps); setNote(q.data.run.note || '') } }, [q.data])
  const [sp] = useSearchParams(); const focusStep = Number(sp.get('step')) || null
  const msgs = useQuery({ queryKey: ['portal', token, 'stepmsgs', runId], queryFn: () => portal.stepMessages(token, runId), retry: false })
  useEffect(() => { if (msgs.isSuccess) qc.invalidateQueries({ queryKey: ['portal', token], exact: true }) }, [msgs.isSuccess, qc, token])  // les messages lus font disparaître la pastille
  const reply = useMutation({
    mutationFn: ({ position, content }) => portal.stepReply(token, runId, position, content),
    onSuccess: (data) => qc.setQueryData(['portal', token, 'stepmsgs', runId], data),
    onError: (e) => showToast(e),
  })
  useEffect(() => { if (focusStep && steps) setTimeout(() => document.getElementById(`step-${focusStep}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250) }, [focusStep, !!steps]) // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isError) return <Shell token={token} title="Test introuvable" back={`/join/${token}`}><Err e={q.error} /></Shell>
  if (!q.data || !steps) return <Shell token={token} eyebrow={<Sk w={110} h={12} />} title={<Sk w={240} h={28} />} back={`/join/${token}`} dock={<Sk h={52} r={14} />}><SkRun /></Shell>
  const { scenario: sc, canEdit } = q.data
  { const runs = home.data?.runs || []; const idx = runs.findIndex((r) => r.id === runId)
    if (idx > 0 && !done(runs[idx].status) && runs.slice(0, idx).some((r) => !done(r.status)))
      return <Shell token={token} title="Test verrouillé" back={`/join/${token}`}><div className={s.empty}><Lock size={40} /><h2>Un test à la fois</h2><p>Terminez d'abord le test précédent pour débloquer celui-ci.</p></div></Shell> }
  const patchStep = (pos, patch) => setSteps((cur) => cur.map((x) => (x.position === pos ? { ...x, ...patch } : x)))
  // Enregistre UNE étape : mise à jour optimiste, annulée si le serveur refuse.
  const saveStep = async (pos, patch) => {
    if (busy[pos]) return
    const prev = steps.find((x) => x.position === pos); const merged = { ...prev, ...patch }
    haptic(); patchStep(pos, patch); setBusy((b) => ({ ...b, [pos]: true }))
    try {
      await portal.runRecord(token, runId, 'IN_PROGRESS', null, [{ position: pos, status: merged.status, comment: merged.comment }])
      qc.invalidateQueries({ queryKey: ['portal', token], exact: true })
    } catch (e) {
      patchStep(pos, { status: prev.status, comment: prev.comment }); showToast(e)
    } finally { setBusy((b) => ({ ...b, [pos]: false })) }
  }
  const validateAll = async () => {
    const targets = steps.filter((x) => x.status === 'PENDING'); if (!targets.length) return
    haptic(); const prevList = targets.map((x) => ({ position: x.position, status: 'PENDING', comment: x.comment }))
    const ids = new Set(targets.map((x) => x.position))
    setSteps((cur) => cur.map((x) => (ids.has(x.position) ? { ...x, status: 'PASSED' } : x))); setBulk(true)
    try {
      await portal.runRecord(token, runId, 'IN_PROGRESS', null, targets.map((x) => ({ position: x.position, status: 'PASSED', comment: x.comment })))
      qc.invalidateQueries({ queryKey: ['portal', token], exact: true })
      showToast(`${targets.length} étape${targets.length > 1 ? 's' : ''} validée${targets.length > 1 ? 's' : ''}`, {
        ok: true, action: { label: 'Annuler', fn: async () => {
          setSteps((cur) => cur.map((x) => (ids.has(x.position) ? { ...x, status: 'PENDING' } : x)))
          try { await portal.runRecord(token, runId, 'IN_PROGRESS', null, prevList) } catch (e) { showToast(e); qc.invalidateQueries({ queryKey: ['portal', token, 'run', runId] }) }
        } },
      })
    } catch (e) {
      setSteps((cur) => cur.map((x) => (ids.has(x.position) ? { ...x, status: 'PENDING' } : x))); showToast(e)
    } finally { setBulk(false) }
  }
  const finish = async (status) => {
    setFinishing(true)
    try { await portal.runRecord(token, runId, status, note, null); await qc.invalidateQueries({ queryKey: ['portal', token], exact: true }); nav(`/join/${token}`) }
    catch (e) { showToast(e); setFinishing(false) }
  }
  const total = steps.length; const pending = steps.filter((x) => x.status === 'PENDING'); const doneN = total - pending.length
  const hasIssue = steps.some((x) => ['FAILED', 'BLOCKED'].includes(x.status))
  const final = steps.some((x) => x.status === 'FAILED') ? 'FAILED' : steps.some((x) => x.status === 'BLOCKED') ? 'BLOCKED' : steps.every((x) => x.status === 'SKIPPED') ? 'SKIPPED' : 'PASSED'
  const goPending = () => document.getElementById(`step-${pending[0].position}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  const dock = !canEdit ? null : (<>
    <div className={s.dockMeta}><span>{doneN} sur {total} étape{total > 1 ? 's' : ''} validée{doneN > 1 ? 's' : ''}</span><span>{total ? Math.round((doneN / total) * 100) : 0}%</span></div>
    <div className={s.dockBar}><i style={{ width: `${total ? (doneN / total) * 100 : 0}%` }} /></div>
    {pending.length > 0
      ? <button className={`${s.btn} ${s.ghost}`} onClick={goPending}><ChevronRight size={18} style={{ transform: 'rotate(90deg)' }} />Aller à l'étape {pending[0].position}</button>
      : <button className={s.btn} disabled={finishing} onClick={() => finish(final)}>{finishing ? <Loader size={18} className={s.spin} /> : <Flag size={18} />}{final === 'PASSED' ? 'Terminer le test' : 'Terminer avec problème'}</button>}
  </>)
  return (
    <Shell token={token} eyebrow={`${sc.code} · ${sc.priority}${sc.minutes ? ` · ~${sc.minutes} min` : ''}`} title={sc.title} back={`/join/${token}`} dock={dock}>
      {canEdit && <PaymentNotice token={token} runId={runId} sc={sc} />}
      {!canEdit && <div className={s.banner}><AlertTriangle size={18} />La campagne n'est pas en cours : lecture seule.</div>}
      {done(q.data.run.status) && canEdit && <div className={s.banner}><Check size={18} />Résultat enregistré : {ST[q.data.run.status]}. Modifiez une étape pour le refaire.</div>}
      {sc.summary && <p className={s.lead}>{sc.summary}</p>}
      {(sc.preconditionsMd || sc.testDataMd) && (
        <div className={s.card}>
          {sc.preconditionsMd && <><div className={s.label}>Avant de commencer</div><div className={s.md}><Markdown>{sc.preconditionsMd}</Markdown></div></>}
          {sc.testDataMd && <><div className={s.label} style={{ marginTop: 14 }}>Données à utiliser</div><div className={s.md}><Markdown>{sc.testDataMd}</Markdown></div></>}
        </div>
      )}
      <div className={s.sectionRow}>
        <div className={s.sectionT}>Étapes</div>
        {canEdit && pending.length > 1 && (
          <button className={s.linkBtn} disabled={bulk} onClick={validateAll}>
            {bulk ? <Loader size={16} className={s.spin} /> : <Check size={16} />}Tout valider ({pending.length})
          </button>
        )}
      </div>
      {steps.map((st) => {
        const b = !!busy[st.position]
        const btn = (v, cls, icon, label) => (
          <button key={v} className={st.status === v ? s[cls] : ''} disabled={b || bulk} aria-pressed={st.status === v} onClick={() => st.status !== v && saveStep(st.position, { status: v })}>
            {b && st.status === v ? <Loader size={20} className={s.spin} /> : icon}{label}
          </button>
        )
        return (
          <div id={`step-${st.position}`} key={st.position} className={`${s.step} ${s[st.status] || ''} ${focusStep === st.position ? s.focusStep : ''}`}>
            <div className={s.num}>{st.status === 'PASSED' ? <Check size={16} /> : st.status === 'FAILED' ? <X size={16} /> : st.status === 'BLOCKED' ? <Ban size={14} /> : st.position}</div>
            <div className={s.grow}>
              <div className={`${s.md} ${s.title}`}><Markdown>{parseSim(st.actionMd).text}</Markdown></div>
              {canEdit && parseSim(st.actionMd).sim && <SimButton token={token} runId={runId} position={st.position} action={parseSim(st.actionMd).sim} />}
              <div className={s.exp}><div className={s.label}>Résultat attendu</div><div className={s.md}><Markdown>{st.expectedMd}</Markdown></div></div>
              {canEdit && (
                <div className={s.seg} style={{ marginBottom: 0 }}>
                  {btn('PASSED', 'okOn', <Check size={20} />, 'OK')}
                  {btn('FAILED', 'koOn', <X size={20} />, 'Échec')}
                  {btn('BLOCKED', 'wnOn', <Ban size={20} />, 'Bloqué')}
                </div>
              )}
              {canEdit && ['FAILED', 'BLOCKED'].includes(st.status) && (
                <textarea className={s.input} style={{ marginTop: 12, minHeight: 80 }} placeholder="Que s'est-il passé ? (facultatif)" value={st.comment || ''}
                  onChange={(e) => patchStep(st.position, { comment: e.target.value })}
                  onBlur={() => saveStep(st.position, {})} />
              )}
              <StepChat messages={(msgs.data || []).filter((m) => m.position === st.position)} canReply={canEdit}
                busy={reply.isPending && reply.variables?.position === st.position}
                onSend={(content) => reply.mutateAsync({ position: st.position, content })} />
            </div>
          </div>
        )
      })}
      {canEdit && hasIssue && pending.length === 0 && (
        <button className={`${s.btn} ${s.ghost}`} style={{ marginBottom: 12 }} onClick={() => nav(`/join/${token}/signaler?run=${runId}`)}><Bug size={18} />Signaler le problème</button>
      )}
      {q.data.findings.length > 0 && <p className={s.meta}>Signalements liés : {q.data.findings.map((f) => f.code).join(', ')}</p>}
      {canEdit && <label className={s.field} style={{ marginTop: 16 }}><span>Remarque générale (facultatif)</span><textarea className={s.input} value={note} onChange={(e) => setNote(e.target.value)} /></label>}
      <Toast t={toast} onClose={closeToast} />
    </Shell>
  )
}

const SEV = [
  ['MINOR', 'Mineur', 'Petit défaut, je peux continuer', 'sevLow'],
  ['MAJOR', 'Gênant', 'Ça me gêne mais je peux contourner', 'sevMid'],
  ['CRITICAL', 'Bloquant', 'Je ne peux plus avancer', 'sevHigh'],
]
const TYPE_HELP = { BUG: 'Quelque chose ne marche pas', UX: 'Confus ou peu agréable', SUGGESTION: 'Une idée pour améliorer', QUESTION: 'Je ne comprends pas' }
const DRAFT0 = { type: 'BUG', severity: 'MAJOR', title: '', description: '', reproductionSteps: '' }
const grow = (e) => { e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 320)}px` }

function Report({ token }) {
  const [sp] = useSearchParams(); const nav = useNavigate(); const qc = useQueryClient()
  const home = useHome(token); const runId = sp.get('run')
  const run = home.data?.runs.find((r) => r.id === runId); const tester = home.data?.tester
  const key = `handyra-draft-${token}`
  const [f, setF] = useState(() => { try { return { ...DRAFT0, ...JSON.parse(localStorage.getItem(key) || '{}') } } catch { return DRAFT0 } })
  const [restored] = useState(() => !!(f.title || f.description))
  const [sent, setSent] = useState(null); const [showRepro, setShowRepro] = useState(!!f.reproductionSteps)
  const titleRef = useRef(null); const descRef = useRef(null); const fileRef = useRef(null)
  const [files, setFiles] = useState([]); const [attachWarn, setAttachWarn] = useState(false)
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(f)) } catch { /* ignore */ } }, [f, key])
  const addFiles = (list) => {
    const room = 4 - files.length
    Array.from(list).slice(0, room).forEach((file) => {
      const id = `${Date.now()}-${Math.random()}`; const preview = URL.createObjectURL(file)
      setFiles((cur) => [...cur, { id, preview, status: 'up' }])
      uploadImage(token, file)
        .then((data) => setFiles((cur) => cur.map((x) => (x.id === id ? { ...x, status: 'ok', data } : x))))
        .catch((e) => setFiles((cur) => cur.map((x) => (x.id === id ? { ...x, status: 'err', error: e.message } : x))))
    })
    if (fileRef.current) fileRef.current.value = ''
  }
  const uploading = files.some((x) => x.status === 'up')
  const m = useMutation({
    mutationFn: async () => {
      const r = await portal.findingCreate(token, { ...f, runId: runId || null, severity: f.type === 'BUG' ? f.severity : null })
      const ok = files.filter((x) => x.status === 'ok').map((x) => x.data)
      if (ok.length) { try { await portal.findingAttach(token, r.code, ok) } catch { setAttachWarn(true) } }
      return r
    },
    onSuccess: (r) => { try { localStorage.removeItem(key) } catch { /* ignore */ } qc.invalidateQueries({ queryKey: ['portal', token] }); setSent(r.code) },
  })
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const hint = !f.title.trim() ? 'Ajoutez un titre' : !f.description.trim() ? 'Décrivez ce qui s\'est passé' : uploading ? 'Envoi des images…' : null
  const submit = () => { if (uploading) return; if (hint) { (!f.title.trim() ? titleRef : descRef).current?.focus(); return } haptic(); m.mutate() }

  if (sent) {
    return (
      <Shell token={token} eyebrow={sent} title="Merci, c'est envoyé">
        <div className={s.success}>
          <div className={s.successIco}><Check size={44} strokeWidth={3} /></div>
          <p>L'équipe Handyra a bien reçu votre retour. Vous serez prévenu ici si nous avons besoin de précisions.</p>{attachWarn && <div className={s.banner} style={{ textAlign: 'left' }}><AlertTriangle size={18} />Les images n'ont pas pu être jointes. Vous pouvez les décrire dans la conversation.</div>}
          <button className={s.btn} onClick={() => nav(`/join/${token}/retours/${sent}`, { replace: true })}>Voir mon signalement</button>
          <button className={`${s.btn} ${s.ghost}`} style={{ marginTop: 8 }} onClick={() => nav(runId ? `/join/${token}/test/${runId}` : `/join/${token}`, { replace: true })}>{runId ? 'Retourner au test' : 'Retour à mes tests'}</button>
        </div>
      </Shell>
    )
  }
  const label = { BUG: 'Que s\'est-il passé ?', UX: 'Qu\'est-ce qui est confus ?', SUGGESTION: 'Votre idée', QUESTION: 'Votre question' }[f.type]
  return (
    <Shell token={token} eyebrow="Nouveau signalement" title="Qu'avez-vous remarqué ?" back={runId ? `/join/${token}/test/${runId}` : `/join/${token}`}
      dock={<>
        <button className={`${s.btn} ${hint ? s.ghost : ''}`} disabled={m.isPending || uploading} onClick={submit}>
          {m.isPending || uploading ? <Loader size={18} className={s.spin} /> : hint ? <ChevronRight size={18} style={{ transform: 'rotate(90deg)' }} /> : <Send size={18} />}
          {m.isPending ? 'Envoi…' : hint || 'Envoyer le signalement'}
        </button>
        {m.error && <p className={s.err} style={{ textAlign: 'center' }}>{m.error.message}</p>}
      </>}>
      {restored && <div className={s.banner} style={{ background: 'var(--navy-s)', color: 'var(--navy)' }}><Check size={18} /><span className={s.grow}>Brouillon restauré</span>
        <button className={s.toastBtn} style={{ color: 'var(--navy)' }} onClick={() => setF(DRAFT0)}>Effacer</button></div>}
      {run && <div className={s.ctx}><ClipboardList size={18} /><div className={s.grow}><div className={s.label} style={{ margin: 0 }}>Lié au test</div><div className={s.title}>{run.title}</div></div></div>}
      <div className={s.label}>Type</div>
      <div className={s.typeGrid}>{TYPES.map(([k, l, Ico]) => (
        <button key={k} className={`${s.typeCard} ${f.type === k ? s.typeOn : ''}`} aria-pressed={f.type === k} onClick={() => setF({ ...f, type: k })}>
          {Ico && <Ico size={22} />}<b>{l}</b><small>{TYPE_HELP[k]}</small>
        </button>))}</div>
      {f.type === 'BUG' && (<>
        <div className={s.label}>Gravité</div>
        <div className={s.sevList} role="radiogroup">{SEV.map(([k, l, d, c]) => (
          <button key={k} role="radio" aria-checked={f.severity === k} className={`${s.sev} ${f.severity === k ? s.sevOn : ''}`} onClick={() => setF({ ...f, severity: k })}>
            <span className={`${s.dot} ${s[c]}`} /><span className={s.grow}><b>{l}</b><small>{d}</small></span>
            <span className={s.radio}>{f.severity === k && <Check size={14} strokeWidth={3} />}</span>
          </button>))}</div>
      </>)}
      <label className={s.field} style={{ marginTop: 20 }}><span className={s.fieldRow}>Titre court<em>{f.title.length}/120</em></span>
        <input ref={titleRef} className={s.input} value={f.title} maxLength={120} onChange={set('title')} enterKeyHint="next" autoCapitalize="sentences"
          placeholder={f.type === 'BUG' ? 'ex. L\'app se ferme à la publication' : f.type === 'SUGGESTION' ? 'ex. Ajouter un mode hors ligne' : 'Résumez en une phrase'} /></label>
      <label className={s.field}><span className={s.fieldRow}>{label}</span>
        <textarea ref={descRef} className={s.input} value={f.description} onChange={(e) => { set('description')(e); grow(e) }} onFocus={grow}
          placeholder="Sur quel écran ? Qu'attendiez-vous ? Que s'est-il passé ?" /></label>
      {f.type === 'BUG' && (showRepro
        ? <label className={s.field}><span className={s.fieldRow}>Comment le reproduire ? <em>facultatif</em></span>
          <textarea className={s.input} value={f.reproductionSteps} onChange={(e) => { set('reproductionSteps')(e); grow(e) }} onFocus={grow} placeholder={'1. J\'ouvre…\n2. Je touche…\n3. Le problème apparaît'} /></label>
        : <button className={s.linkBtn} style={{ marginBottom: 12 }} onClick={() => setShowRepro(true)}><Plus size={16} />Ajouter les étapes pour reproduire</button>)}
      <div className={s.label} style={{ marginTop: 4 }}>Captures d'écran <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>· facultatif</span></div>
      {files.some((x) => x.status === 'err') && <div className={s.err} style={{ marginTop: 0 }}>{files.find((x) => x.status === 'err').error}</div>}
      <div className={s.thumbs}>
        {files.map((x) => (
          <div key={x.id} className={s.thumb}>
            <img src={x.preview} alt="" />
            {x.status === 'up' && <div className={s.thumbOv}><Loader size={22} className={s.spin} /></div>}
            {x.status === 'err' && <button className={`${s.thumbOv} ${s.thumbErr}`} aria-label="Erreur, retirer" onClick={() => setFiles((c) => c.filter((y) => y.id !== x.id))}><AlertTriangle size={20} /><small>Échec</small></button>}
            {x.status !== 'err' && <button className={s.thumbX} aria-label="Retirer" onClick={() => setFiles((c) => c.filter((y) => y.id !== x.id))}><X size={14} /></button>}
          </div>))}
        {files.length < 4 && <button className={s.addThumb} onClick={() => fileRef.current?.click()}><ImagePlus size={24} /><small>Ajouter</small></button>}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
      </div>
      {tester && <div className={s.device}>Envoyé depuis <b>{[tester.deviceModel, tester.platform === 'IOS' ? 'iOS' : tester.platform === 'ANDROID' ? 'Android' : null, tester.osVersion].filter(Boolean).join(' · ') || 'votre téléphone'}</b></div>}
    </Shell>
  )
}

const TYPE_LABEL = { BUG: 'Bug', UX: 'Confort', SUGGESTION: 'Idée', QUESTION: 'Question' }
const TYPE_ICON = { BUG: Bug, UX: Palette, SUGGESTION: Lightbulb, QUESTION: HelpCircle }
const SEV_LABEL = { MINOR: 'Mineur', MAJOR: 'Gênant', CRITICAL: 'Bloquant', BLOCKER: 'Bloquant', TRIVIAL: 'Mineur' }
const STATUS_INFO = {
  NEW: { t: 'Bien reçu', d: 'L\'équipe va examiner votre signalement.', I: Clock },
  NEED_INFO: { t: 'Précisions demandées', d: 'L\'équipe a besoin d\'un complément de votre part.', I: MessageSquare },
  CONFIRMED: { t: 'Confirmé', d: 'Merci ! Le problème est confirmé, nous nous en occupons.', I: Check },
  REJECTED: { t: 'Non retenu', d: 'Ce signalement ne sera pas traité. Merci de votre aide.', I: X },
}
const rel = (iso) => {
  const d = new Date(iso); const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'à l\'instant'
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`
  if (diff < 172800) return 'hier'
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}
const hhmm = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
const dayLabel = (iso) => {
  const d = new Date(iso); const t = new Date(); const dd = Math.floor((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000)
  return dd <= 0 ? 'Aujourd\'hui' : dd === 1 ? 'Hier' : dd < 7 ? 'Cette semaine' : 'Plus ancien'
}
const FILTERS = [['ALL', 'Tous'], ['REPLY', 'À répondre'], ['OPEN', 'En cours'], ['DONE', 'Traités']]

function Findings({ token }) {
  const nav = useNavigate(); const q = useHome(token); const [flt, setFlt] = useState('ALL')
  return (
    <Gate token={token} q={q} skeleton={<SkList />}>{(d) => {
      const match = { ALL: () => true, REPLY: (f) => f.status === 'NEED_INFO', OPEN: (f) => f.status === 'NEW', DONE: (f) => ['CONFIRMED', 'REJECTED'].includes(f.status) }
      const cnt = (k) => d.findings.filter(match[k]).length
      const list = d.findings.filter(match[flt])
      const groups = []; list.forEach((f) => { const g = dayLabel(f.createdAt); const last = groups[groups.length - 1]; if (last?.g === g) last.items.push(f); else groups.push({ g, items: [f] }) })
      const reply = cnt('REPLY')
      return (
        <Shell token={token} eyebrow={`${d.findings.length} signalement${d.findings.length > 1 ? 's' : ''}`} title="Mes retours">
          {reply > 0 && <div className={`${s.banner} ${s.tap}`} onClick={() => setFlt('REPLY')}><MessageSquare size={18} /><span className={s.grow}>{reply} réponse{reply > 1 ? 's' : ''} attendue{reply > 1 ? 's' : ''} de votre part</span><ChevronRight size={18} /></div>}
          {d.findings.length > 0 && (
            <div className={s.chips} role="tablist">{FILTERS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={flt === k} className={`${s.chip} ${flt === k ? s.chipOn : ''}`} onClick={() => setFlt(k)}>{l}<em>{cnt(k)}</em></button>))}</div>
          )}
          {d.findings.length === 0 && (
            <div className={s.empty}><div className={s.emptyIco}><MessageSquare size={30} /></div><h2>Aucun retour pour l'instant</h2>
              <p>Un bug, une idée, un détail qui vous gêne ? Appuyez sur + pour nous le dire en quelques secondes.</p>
              <button className={s.btn} style={{ marginTop: 20, maxWidth: 280 }} onClick={() => nav(`/join/${token}/signaler`)}><Plus size={18} />Faire un signalement</button></div>
          )}
          {d.findings.length > 0 && list.length === 0 && <div className={s.empty}><h2>Rien ici</h2><p>Aucun signalement dans cette catégorie.</p></div>}
          {groups.map((g) => (
            <div key={g.g}>
              <div className={s.section}>{g.g}</div>
              {g.items.map((f) => {
                const Ic = TYPE_ICON[f.type] || Bug
                return (
                  <div key={f.code} className={`${s.fcard} ${s.tap} ${f.needsReply ? s.fcardAlert : ''}`} onClick={() => nav(`/join/${token}/retours/${f.code}`)}>
                    <div className={s.row} style={{ alignItems: 'flex-start' }}>
                      <div className={`${s.ico} ${s['t' + f.type] || ''}`}><Ic size={20} /></div>
                      <div className={s.grow}>
                        <div className={s.ftitle}>{f.title}</div>
                        <div className={s.meta}>{TYPE_LABEL[f.type] || 'Retour'} · {f.code} · {rel(f.createdAt)}</div>
                        <div style={{ marginTop: 8 }}><Pill v={f.status} dot /></div>
                      </div>
                      <ChevronRight size={20} className={s.chev} style={{ marginTop: 10 }} />
                    </div>
                    {f.needsReply && <div className={s.alertStrip}><MessageSquare size={14} />L'équipe attend votre réponse</div>}
                  </div>
                )
              })}
            </div>
          ))}
        </Shell>
      )
    }}</Gate>
  )
}

function Finding({ token }) {
  const { code } = useParams(); const qc = useQueryClient(); const [txt, setTxt] = useState(''); const endRef = useRef(null); const taRef = useRef(null)
  const [toast, showToast, closeToast] = useToast()
  const q = useQuery({ queryKey: ['portal', token, 'f', code], queryFn: () => portal.findingGet(token, code), retry: false })
  const m = useMutation({
    mutationFn: () => portal.findingComment(token, code, txt.trim()),
    onSuccess: (r) => { setTxt(''); if (taRef.current) taRef.current.style.height = 'auto'; qc.setQueryData(['portal', token, 'f', code], r); qc.invalidateQueries({ queryKey: ['portal', token], exact: true }); showToast('Message envoyé', { ok: true }) },
    onError: (e) => showToast(e),
  })
  useEffect(() => { if (q.data?.comments?.length) endRef.current?.scrollIntoView({ block: 'end' }) }, [q.data?.comments?.length])
  if (q.isError) return <Shell token={token} title="Introuvable" back={`/join/${token}/retours`}><Err e={q.error} /></Shell>
  const f = q.data
  if (!f) return <Shell token={token} eyebrow={<Sk w={90} h={12} />} title={<Sk w={220} h={28} />} back={`/join/${token}/retours`}><SkRow /><SkRow /></Shell>
  const info = STATUS_INFO[f.status] || STATUS_INFO.NEW; const SI = info.I; const Ic = TYPE_ICON[f.type] || Bug
  const step = f.status === 'NEW' ? 1 : f.status === 'NEED_INFO' ? 1 : 2
  const steps = [['Reçu', 0], ['Examen', 1], [f.status === 'REJECTED' ? 'Non retenu' : 'Confirmé', 2]]
  const composer = f.canReply ? (
    <div className={s.composer}>
      <textarea ref={taRef} className={s.composeInput} rows={1} value={txt} maxLength={3000} placeholder={f.status === 'NEED_INFO' ? 'Répondre à l\'équipe…' : 'Ajouter une précision…'}
        onChange={(e) => { setTxt(e.target.value); grow(e) }} />
      <button className={s.sendBtn} aria-label="Envoyer" disabled={!txt.trim() || m.isPending} onClick={() => { haptic(); m.mutate() }}>
        {m.isPending ? <Loader size={20} className={s.spin} /> : <Send size={20} />}</button>
    </div>
  ) : null
  return (
    <Shell token={token} eyebrow={`${TYPE_LABEL[f.type] || 'Retour'} · ${f.code}`} title={f.title} back={`/join/${token}/retours`} dock={composer}>
      <div className={`${s.statusCard} ${s['st' + f.status] || ''}`}>
        <div className={s.row} style={{ alignItems: 'flex-start' }}>
          <div className={s.statusIco}><SI size={20} /></div>
          <div className={s.grow}><div className={s.title}>{info.t}</div><div className={s.statusD}>{info.d}</div></div>
        </div>
        <div className={s.track} aria-hidden="true">{steps.map(([l, i]) => (
          <div key={l} className={`${s.trackStep} ${i < step ? s.trackDone : ''} ${i === step ? s.trackNow : ''}`}><span className={s.trackDot} /><span>{l}</span></div>))}</div>
      </div>
      {f.note && <div className={s.noteCard}><div className={s.noteIco}><MessageSquare size={18} /></div><div className={s.grow}><div className={s.label} style={{ margin: 0 }}>Message de l'équipe</div><div className={s.noteTxt}>{f.note}</div></div></div>}
      <div className={s.card}>
        <div className={s.row} style={{ marginBottom: 12 }}>
          <div className={`${s.ico} ${s['t' + f.type] || ''}`}><Ic size={20} /></div>
          <div className={s.grow}><div className={s.title}>{TYPE_LABEL[f.type] || 'Retour'}</div><div className={s.meta}>Envoyé {rel(f.createdAt)} · {hhmm(f.createdAt)}</div></div>
          {f.severity && <span className={`${s.pill} ${s['sv' + f.severity] || ''}`}>{SEV_LABEL[f.severity] || f.severity}</span>}
        </div>
        <div className={s.md}><Markdown>{f.description}</Markdown></div>
        {f.attachments?.length > 0 && <div className={s.thumbs} style={{ marginTop: 12, marginBottom: 0 }}>{f.attachments.map((a) => (
          <a key={a.id} className={s.thumb} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt="Capture d'écran" loading="lazy" /></a>))}</div>}
      </div>
      <div className={s.section}>Conversation</div>
      {f.comments.length === 0 && <p className={s.convEmpty}>Aucun échange pour l'instant. Si l'équipe a une question, elle apparaîtra ici.</p>}
      <div className={s.chat}>{f.comments.map((c, i) => (
        <div key={i} className={`${s.bubbleRow} ${c.fromTeam ? '' : s.mine}`}>
          {c.fromTeam && <div className={s.avatar}>H</div>}
          <div className={`${s.bubble} ${c.fromTeam ? s.bTeam : s.bMine}`}>
            <div className={s.bWho}>{c.fromTeam ? 'Équipe Handyra' : 'Vous'}</div>
            <div className={s.bText}>{c.content}</div>
            <div className={s.bTime}>{hhmm(c.createdAt)}</div>
          </div>
        </div>))}</div>
      {!f.canReply && <p className={s.convEmpty}>La campagne est terminée : les échanges sont clos.</p>}
      <div ref={endRef} />
      <Toast t={toast} onClose={closeToast} />
    </Shell>
  )
}

const consentKey = (token) => `handyra-portal-consent:${token}`
const readConsent = (token) => { try { return !!localStorage.getItem(consentKey(token)) } catch { return false } }

const STEPS = [
  { ico: <ListChecks size={18} />, t: 'Suivez vos tests', d: 'Chaque test est une courte série d’étapes. Faites-les dans l’ordre, à votre rythme, en plusieurs fois si vous voulez : votre progression est enregistrée.' },
  { ico: <MousePointerClick size={18} />, t: 'Dites ce qui se passe', d: 'Pour chaque étape, touchez OK si tout est normal, Échec si le résultat est différent, ou Bloqué si vous ne pouvez pas continuer.' },
  { ico: <Plus size={18} />, t: 'Signalez un problème', d: 'Un bug, un texte confus, une idée ? Touchez le bouton + : décrivez en quelques mots et ajoutez une capture d’écran.' },
  { ico: <Bell size={18} />, t: 'Suivez les réponses', d: 'Notre équipe vous répond ici. Vous recevez un e-mail à chaque réponse.' },
]

const BRAND_LOGO = 'https://pub-ab55a0ec7dd04f088db5a4ebfbb0c957.r2.dev/brand/logo_light.png'

function Welcome({ token, name, logo, onDone }) {
  const [logoOk, setLogoOk] = useState(true)
  const m = useMutation({
    mutationFn: () => portal.consent(token),
    onSettled: () => { try { localStorage.setItem(consentKey(token), '1') } catch { /* privé */ } onDone() },
  })
  return (
    <div className={s.root} style={{ paddingBottom: 0 }}>
      <div className={s.welcome}>
        <div className={s.wHero}>
          <div className={s.wMark}>{logoOk ? <img src={logo && !/handyra\.com\//.test(logo) ? logo : BRAND_LOGO} alt="Handyra" onError={() => setLogoOk(false)} /> : 'H'}</div>
          <div className={s.wKicker}>Programme de tests · Version 1.0.0</div>
          <h1 className={s.wTitle}>{name ? `Bienvenue ${name.split(' ')[0]}` : 'Bienvenue'}, et merci !</h1>
          <p className={s.wLead}>Vous nous aidez à vérifier Handyra avant son lancement. Voici comment ça se passe.</p>
        </div>
        <div className={s.wBody}>
          <ol className={s.wSteps}>
            {STEPS.map(({ ico, t, d }, i) => (
              <li key={t} className={s.wStep}>
                <span className={s.wIco}>{ico}</span>
                <div><div className={s.wStepT}>{i + 1}. {t}</div><div className={s.wStepD}>{d}</div></div>
              </li>
            ))}
          </ol>
          <div className={s.wPrivacy}>
            <ShieldCheck size={20} />
            <div>
              <b>Vos données</b>
              <p>Nous enregistrons vos réponses, vos signalements et captures d’écran, ainsi que le modèle et la version de votre téléphone, uniquement pour corriger Handyra. Nous n’accédons ni à vos contacts ni à vos photos. Votre lien est personnel : ne le partagez pas.</p>
            </div>
          </div>
        </div>
        <div className={s.wDock}>
          <p className={s.wConsent}>En continuant, vous acceptez que ces informations soient utilisées par l’équipe Handyra pour ces tests.</p>
          <button className={s.btn} onClick={() => m.mutate()} disabled={m.isPending}>{m.isPending ? 'Un instant…' : 'J’accepte et je commence'}</button>
        </div>
      </div>
    </div>
  )
}

/** Navigateurs intégrés (WhatsApp, Facebook, Instagram, e-mail…) : ils bloquent le téléchargement d'un APK. */
const inAppBrowser = () => /; wv\)|FBAN|FBAV|Instagram|Line\/|Snapchat|MicroMessenger|TikTok|Messenger|GSA\//i.test(navigator.userAgent || '')

function AppDownload({ releases }) {
  const [plat] = useState(() => detectDevice().platform)
  const [copied, setCopied] = useState(false)
  const [started, setStarted] = useState(false)
  const [arch, setArch] = useState(null) // 'ARM64' | 'ARMV7' | null
  useEffect(() => {
    navigator.userAgentData?.getHighEntropyValues?.(['architecture', 'bitness']).then((h) => {
      if (h?.architecture === 'arm') setArch(h.bitness === '32' ? 'ARMV7' : 'ARM64')
    }).catch(() => {})
  }, [])
  const cands = (releases || []).filter((r) => (plat ? r.platform === plat : true))
  if (!cands.length) return null
  const pick = (a) => cands.find((r) => r.abi === a)
  const rel = (arch && pick(arch)) || pick('UNIVERSAL') || cands[0]
  const others = cands.filter((r) => r !== rel && r.platform === 'ANDROID')
  const ios = rel.platform === 'IOS'
  const blocked = !ios && inAppBrowser()
  const abs = new URL(rel.downloadUrl, window.location.href)
  const chrome = `intent://${abs.host}${abs.pathname}${abs.search}#Intent;scheme=${abs.protocol.replace(':', '')};package=com.android.chrome;end`
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2500) } catch { /* ignoré */ }
  }
  const abiTxt = { ARM64: ' · 64 bits', ARMV7: ' · 32 bits' }[rel.abi] || ''
  const fit = ios ? null
    : rel.abi === 'UNIVERSAL' ? { ok: true, t: 'Compatible avec tous les téléphones Android' }
    : arch && rel.abi === arch ? { ok: true, t: `Adaptée à votre téléphone (${rel.abi === 'ARM64' ? '64' : '32'} bits)` }
    : { ok: false, t: `Version ${rel.abi === 'ARM64' ? '64' : '32'} bits : si l’installation échoue, essayez l’autre version ci-dessous` }
  const meta = `Version ${rel.version}${rel.build ? ` (${rel.build})` : ''}${rel.fileSize ? ` · ${(rel.fileSize / 1048576).toFixed(0)} Mo` : ''}${ios ? '' : ` · Android${abiTxt}`}`
  return (
    <div className={s.dlWrap}>
      <a className={s.dl} href={blocked ? chrome : rel.downloadUrl} onClick={() => !blocked && !ios && setStarted(true)} {...(blocked ? {} : { download: ios ? undefined : '' })}>
        <span className={s.dlIco}><Download size={20} /></span>
        <span className={s.dlTxt}>
          <b>{ios ? 'Installer via TestFlight' : blocked ? 'Ouvrir dans Chrome pour télécharger' : 'Télécharger l’application'}</b>
          <small>{meta}</small>
        </span>
        <ChevronRight size={18} />
      </a>
      {fit && <p className={`${s.dlFit} ${fit.ok ? s.dlFitOk : ''}`}>{fit.ok ? <Check size={14} /> : <AlertTriangle size={14} />}{fit.t}</p>}
      {blocked && (
        <p className={s.dlHelp}>Ce navigateur intégré bloque les téléchargements. Si rien ne se passe,{' '}
          <button type="button" className={s.dlLink} onClick={copy}>{copied ? 'lien copié ✓' : 'copiez ce lien'}</button>
          {' '}et collez-le dans Chrome.</p>
      )}
      {!ios && !blocked && !started && <p className={s.dlHelp}>Chrome peut afficher « fichier potentiellement dangereux » : c’est normal pour une application de test.</p>}
      {started && (
        <ol className={s.dlSteps}>
          <li><b>Chrome vous avertit ?</b> Touchez <b>Télécharger quand même</b> (ou <b>Conserver</b>).</li>
          <li>Quand le téléchargement est terminé, touchez <b>Ouvrir</b> dans la notification ou dans <b>Téléchargements</b>.</li>
          <li>Si Android le demande, autorisez l’installation depuis cette source, puis touchez <b>Installer</b>.</li>
        </ol>
      )}
      {!ios && others.length > 0 && (
        <p className={s.dlHelp}>L’installation échoue (« application non compatible ») ? Essayez la version{' '}
          {others.map((o, i) => (
            <span key={o.downloadUrl}>{i > 0 && ' ou '}<a className={s.dlLink} href={o.downloadUrl} download="">{{ ARM64: '64 bits', ARMV7: '32 bits', UNIVERSAL: 'universelle' }[o.abi]}</a></span>
          ))}.</p>
      )}
    </div>
  )
}

export default function Portal() {
  const { token } = useParams()
  useEffect(() => {
    const m = document.querySelector('meta[name=theme-color]') || Object.assign(document.createElement('meta'), { name: 'theme-color' })
    const old = m.content; m.content = '#1e3a5f'; document.head.appendChild(m)
    const t = document.title; document.title = 'Handyra · Tests'
    return () => { m.content = old; document.title = t }
  }, [])
  const qc = useQueryClient()
  const q = useHome(token)
  const [local, setLocal] = useState(() => readConsent(token))
  if (q.isSuccess && !q.data?.consentAt && !local) {
    return <Welcome token={token} name={q.data?.tester?.fullName} logo={q.data?.logoUrl} onDone={() => { setLocal(true); qc.invalidateQueries({ queryKey: ['portal', token] }) }} />
  }
  return (
    <Routes>
      <Route index element={<Home token={token} />} />
      <Route path="test/:runId" element={<Run token={token} />} />
      <Route path="signaler" element={<Report token={token} />} />
      <Route path="retours" element={<Findings token={token} />} />
      <Route path="retours/:code" element={<Finding token={token} />} />
    </Routes>
  )
}
