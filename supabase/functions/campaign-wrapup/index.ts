// Edge Function : campaign-wrapup — fin de campagne de tests.
// Appelée par docs.campaign_wrapup() (pg_net, x-notify-secret). Déployer avec --no-verify-jwt.
// Envoie : remerciement (CONTRIBUTOR), message « 0 F » (ZERO), remerciement simple (THANKS), puis le rapport à l'équipe.
// Mode aperçu : { preview: true, previewTo: "adresse" } → un exemplaire de chaque gabarit, rien d'autre.
// Secrets : RESEND_API_KEY, NOTIFY_SECRET, ADMIN_NOTIFY_EMAIL, TESTS_FROM_EMAIL | WELCOME_FROM_EMAIL, WHATSAPP_NUMBER, ADMIN_URL.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
const env = (k: string, d = '') => Deno.env.get(k) ?? d
const FROM = env('TESTS_FROM_EMAIL') || env('WELCOME_FROM_EMAIL') || 'Handyra <onboarding@resend.dev>'
const REPLY_TO = env('WELCOME_REPLY_TO', 'contact@handyra.app')
const TO_ADMIN = env('ADMIN_NOTIFY_EMAIL', 'azonezechiel7@gmail.com')
const WHATSAPP = env('WHATSAPP_NUMBER', '+229 01 98 39 75 24')
const ADMIN = env('ADMIN_URL', 'https://admin.handyra.app').replace(/\/$/, '')
const NAVY = '#1e3a5f'
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const first = (n?: string) => (n ?? '').trim().split(' ')[0]
const wa = () => `https://wa.me/${WHATSAPP.replace(/[^0-9]/g, '')}`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function shell(o: { preheader: string; title: string; body: string; cta?: { label: string; url: string }; foot?: string }) {
  const cta = o.cta ? `<tr><td align="center" style="padding:8px 32px 8px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:12px;background:${NAVY};"><a href="${o.cta.url}" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">${esc(o.cta.label)}</a></td></tr></table></td></tr>` : ''
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#F4F6F9;font-family:Arial,sans-serif;">
<div style="display:none;font-size:1px;color:#F4F6F9;line-height:1px;max-height:0;opacity:0;overflow:hidden;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
<tr><td style="background:${NAVY};padding:26px 32px;"><div style="font-size:18px;font-weight:700;color:#FFFFFF;">Handyra</div><div style="font-size:12px;color:rgba(255,255,255,0.7);margin-top:2px;">Programme de tests · Version 1.0.0</div></td></tr>
<tr><td style="padding:28px 32px 8px;"><h1 style="font-size:22px;font-weight:700;color:#0F1B2D;margin:0 0 14px;line-height:1.3;">${esc(o.title)}</h1>${o.body}</td></tr>${cta}
<tr><td style="padding:16px 32px 22px;"><div style="font-size:12px;line-height:18px;color:#64748B;text-align:center;">${o.foot ?? ''}</div></td></tr>
<tr><td style="background:#F8FAFC;padding:18px 32px;text-align:center;"><div style="font-size:13px;color:#334155;">À très vite,<br><strong style="color:#0F1B2D;">L'équipe Handyra</strong></div><div style="font-size:10px;color:#94A3B8;margin-top:12px;line-height:16px;">Vous recevez cet e-mail car vous avez participé aux tests de Handyra.<br>Handyra · Cotonou, Bénin</div></td></tr>
</table></td></tr></table></body></html>`
}
const p = (t: string) => `<p style="font-size:14px;line-height:22px;color:#334155;margin:0 0 14px;">${t}</p>`
const box = (t: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;"><tr><td style="background:#F4F6F9;border-radius:14px;padding:14px 16px;font-size:14px;line-height:22px;color:#0F1B2D;">${t}</td></tr></table>`

type T = { name?: string; email: string; group: string; done: number; total: number; steps: number; findings: number }

function mailFor(t: T) {
  const n = first(t.name)
  const hi = n ? `Bonjour ${esc(n)},<br><br>` : ''
  if (t.group === 'CONTRIBUTOR') {
    const bits = [t.done > 0 && `<strong>${t.done}</strong> scénario${t.done > 1 ? 's' : ''} terminé${t.done > 1 ? 's' : ''} sur ${t.total}`,
      t.steps > 0 && `<strong>${t.steps}</strong> étape${t.steps > 1 ? 's' : ''} testée${t.steps > 1 ? 's' : ''}`,
      t.findings > 0 && `<strong>${t.findings}</strong> retour${t.findings > 1 ? 's' : ''} envoyé${t.findings > 1 ? 's' : ''}`].filter(Boolean)
    return {
      subject: `Merci${n ? `, ${n}` : ''} : les tests de Handyra 1.0.0 sont terminés`,
      html: shell({ preheader: 'Merci, sincèrement, pour votre temps et vos retours.', title: n ? `Merci, ${n}` : 'Merci',
        body: p(`${hi}La phase de tests de Handyra 1.0.0 vient de se terminer, et nous voulions vous le dire simplement : <strong>merci</strong>. Sincèrement.`)
          + p('Vous avez pris du temps, sur votre propre téléphone, pour essayer l\'application comme un vrai utilisateur et nous dire ce qui marche… et ce qui ne marche pas. C\'est exactement ce dont nous avions besoin pour corriger, ajuster et lancer Handyra sur de bonnes bases.')
          + (bits.length ? box(`<div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">Votre contribution</div>${bits.join(' · ')}`) : '')
          + p('Vos retours nous aident directement à améliorer l\'application. Vous faites partie des toutes premières personnes à avoir façonné Handyra.'),
        foot: 'Le lien de test est désormais clos : vous n\'avez plus rien à faire.' }),
      text: `${n ? `Bonjour ${n},\n\n` : ''}La phase de tests de Handyra 1.0.0 est terminée. Merci, sincèrement, pour votre temps et vos retours.\n${bits.length ? `\nVotre contribution : ${bits.join(' · ').replace(/<[^>]+>/g, '')}\n` : ''}\nL'équipe Handyra`,
    }
  }
  if (t.group === 'ZERO') {
    return {
      subject: 'Handyra · Résultat du calcul de votre récompense de testeur',
      html: shell({ preheader: 'Résultat du calcul automatique des récompenses.', title: 'Résultat de votre récompense de testeur',
        body: p(`${hi}La phase de tests de Handyra 1.0.0 est clôturée. Le calcul des récompenses a été effectué automatiquement par nos serveurs, sur la base des scénarios réellement réalisés et enregistrés.`)
          + box(`Étapes testées : <strong>0</strong><br>Scénarios terminés : <strong>0</strong> / ${t.total}<br>Récompense calculée : <strong>0 F</strong>`)
          + p('Aucune activité de test n\'a été enregistrée sur votre lien : la récompense calculée est donc nulle.')
          + p('Si vous estimez qu\'il s\'agit d\'une erreur (problème de lien ou de téléphone, tests réalisés mais non enregistrés), vous pouvez <strong>contacter l\'équipe</strong> : votre dossier sera vérifié et une régularisation sera effectuée si elle est justifiée.'),
        cta: { label: 'Contacter l\'équipe', url: wa() },
        foot: `Ou écrivez-nous à <a href="mailto:${REPLY_TO}" style="color:${NAVY};">${esc(REPLY_TO)}</a> (répondre à cet e-mail fonctionne aussi).` }),
      text: `${n ? `Bonjour ${n},\n\n` : ''}La phase de tests de Handyra 1.0.0 est clôturée. Le calcul des récompenses a été effectué automatiquement, sur la base des scénarios réellement réalisés et enregistrés.\n\nÉtapes testées : 0 · Scénarios terminés : 0 / ${t.total} · Récompense calculée : 0 F\n\nAucune activité de test n'a été enregistrée sur votre lien : la récompense calculée est donc nulle.\n\nSi vous estimez qu'il s'agit d'une erreur, contactez l'équipe (WhatsApp ${WHATSAPP} ou ${REPLY_TO}) : votre dossier sera vérifié et une régularisation sera effectuée si elle est justifiée.\n\nL'équipe Handyra`,
    }
  }
  return {
    subject: `Merci d'avoir répondu présent${n ? `, ${n}` : ''}`,
    html: shell({ preheader: 'La phase de tests de Handyra 1.0.0 est terminée.', title: n ? `Merci, ${n}` : 'Merci',
      body: p(`${hi}La phase de tests de Handyra 1.0.0 est terminée. Merci d'avoir accepté notre invitation et d'avoir fait partie de l'aventure.`)
        + p('Vous n\'avez pas pu (ou pas eu le temps) de tester cette fois, et c\'est bien normal : la vie passe avant les tests. Nous espérons vous retrouver pour la suite.'),
      foot: 'Le lien de test est désormais clos : vous n\'avez plus rien à faire.' }),
    text: `${n ? `Bonjour ${n},\n\n` : ''}La phase de tests de Handyra 1.0.0 est terminée. Merci d'avoir accepté notre invitation. Nous espérons vous retrouver pour la suite.\n\nL'équipe Handyra`,
  }
}

async function send(to: string, m: { subject: string; html: string; text: string }) {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, ...m }),
    })
    if (!res.ok) return `ERREUR ${res.status} ${(await res.text()).slice(0, 120)}`
    return 'OK'
  } catch (e) { return `ERREUR ${e instanceof Error ? e.message : e}` }
}

const GL: Record<string, string> = { CONTRIBUTOR: 'Remerciement', ZERO: 'Message « 0 F »', THANKS: 'Remerciement simple' }

function reportMail(d: any, results: { t: T; r: string }[]) {
  const m = d.readiness?.metrics ?? {}, ok = d.readiness?.verdict === 'GO'
  const checks = (d.readiness?.checks ?? []).map((c: any) => `<tr><td style="padding:4px 10px 4px 0;font-size:13px;">${c.ok ? '✅' : '❌'}</td><td style="padding:4px 0;font-size:13px;color:#0F1B2D;">${esc(c.label)}<br><span style="color:#64748B;">${esc(c.detail)}</span></td></tr>`).join('')
  const rows = results.map(({ t, r }) => `<tr><td style="padding:5px 8px 5px 0;font-size:12px;color:#0F1B2D;">${esc(t.name || t.email)}</td><td style="padding:5px 8px 5px 0;font-size:12px;color:#64748B;">${t.steps} ét. · ${t.done}/${t.total} sc. · ${t.findings} ret.</td><td style="padding:5px 0;font-size:12px;color:#64748B;">${GL[t.group]}</td><td style="padding:5px 0 5px 8px;font-size:12px;">${r === 'OK' ? '✅' : '⚠️ ' + esc(r)}</td></tr>`).join('')
  const fb = d.feedback ?? {}, f = d.findings ?? {}
  const failed = results.filter((x) => x.r !== 'OK').length
  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#F4F6F9;font-family:Arial,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 16px;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden;"><tr><td style="height:5px;background:${ok ? '#16A34A' : '#DC2626'};font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:24px 28px;"><div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1.2px;">Handyra · Clôture de campagne</div>
<h1 style="font-size:20px;color:#0F1B2D;margin:8px 0 4px;">${esc(d.campaign?.code)} · ${ok ? 'GO' : 'NO-GO'}</h1><p style="font-size:14px;color:#475569;margin:0 0 16px;">${esc(d.campaign?.name)} : campagne clôturée automatiquement.</p>
<table cellpadding="0" cellspacing="0" style="margin:0 0 14px;"><tr><td style="font-size:13px;color:#64748B;padding:3px 14px 3px 0;">Exécutions</td><td style="font-size:14px;font-weight:700;">${m.runsDone}/${m.runsTotal} terminées · ${m.passed} réussies · ${m.failed} échecs · ${m.blocked} bloquées</td></tr>
<tr><td style="font-size:13px;color:#64748B;padding:3px 14px 3px 0;">Taux de réussite</td><td style="font-size:14px;font-weight:700;">${m.passRate}%</td></tr>
<tr><td style="font-size:13px;color:#64748B;padding:3px 14px 3px 0;">Retours</td><td style="font-size:14px;font-weight:700;">${f.total ?? 0} (${esc(JSON.stringify(f.byStatus ?? {}))})</td></tr>
<tr><td style="font-size:13px;color:#64748B;padding:3px 14px 3px 0;">Avis</td><td style="font-size:14px;font-weight:700;">${fb.count ?? 0}${fb.avg ? ` · moyenne ${fb.avg}/5` : ''}</td></tr></table>
<div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1px;margin:12px 0 6px;">Critères de sortie</div><table cellpadding="0" cellspacing="0">${checks}</table>
<div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1px;margin:16px 0 6px;">Testeurs et e-mails envoyés (${results.length}${failed ? `, ${failed} en erreur` : ''})</div><table cellpadding="0" cellspacing="0">${rows}</table>
<p style="font-size:12px;color:#94A3B8;margin:16px 0 0;">Compte(s) interne(s) exclu(s) de l'envoi : ${esc((d.excluded ?? []).join(', ') || '—')} (leurs exécutions comptent dans les chiffres ci-dessus).</p></td></tr>
<tr><td style="padding:0 28px 26px;"><a href="${ADMIN}/tests/campaigns" style="display:inline-block;background:${NAVY};color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">Ouvrir le dashboard</a></td></tr></table></td></tr></table></body></html>`
  return { subject: `📊 Rapport de clôture · ${d.campaign?.code} · ${ok ? 'GO' : 'NO-GO'}`, html, text: `Rapport de clôture ${d.campaign?.code} : ${ok ? 'GO' : 'NO-GO'}. ${m.passed} réussies, ${m.failed} échecs, taux ${m.passRate}%. ${failed} e-mail(s) en erreur. ${ADMIN}/tests/campaigns` }
}

async function run(d: any) {
  const results: { t: T; r: string }[] = []
  for (const t of (d.testers ?? []) as T[]) { results.push({ t, r: await send(t.email, mailFor(t)) }); await sleep(700) }
  console.log('[campaign-wrapup]', JSON.stringify(results.map((x) => [x.t.email, x.t.group, x.r])))
  console.log('[campaign-wrapup] rapport admin:', await send(TO_ADMIN, reportMail(d, results)))
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!env('NOTIFY_SECRET') || req.headers.get('x-notify-secret') !== env('NOTIFY_SECRET')) return new Response('Forbidden', { status: 403 })
  try {
    const d = await req.json()
    if (d.preview && d.previewTo) {   // un exemplaire de chaque gabarit, sans rien d'autre
      const base = { name: 'Prénom', email: d.previewTo, done: 3, total: 6, steps: 14, findings: 2 }
      for (const g of ['CONTRIBUTOR', 'ZERO', 'THANKS']) { const m = mailFor({ ...base, group: g }); console.log('[preview]', g, await send(d.previewTo, { ...m, subject: `[APERÇU] ${m.subject}` })); await sleep(700) }
      return new Response('preview sent')
    }
    EdgeRuntime.waitUntil(run(d))
    return new Response('accepted', { status: 202 })
  } catch (e) { console.error('[campaign-wrapup]', e); return new Response('Error', { status: 500 }) }
})
