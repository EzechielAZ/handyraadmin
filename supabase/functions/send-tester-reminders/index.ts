// Edge Function : send-tester-reminders — relances (e-mail) aux testeurs.
// Appelée chaque jour par pg_cron (x-notify-secret). Les règles (1 tous les 3 jours, 5 max, silence de 2 jours) sont dans public.reminders_due().
// Déployer avec --no-verify-jwt. Secrets : RESEND_API_KEY, NOTIFY_SECRET, TESTS_FROM_EMAIL | WELCOME_FROM_EMAIL, PORTAL_URL, WHATSAPP_NUMBER.
// ?dry=1 : renvoie les destinataires sans rien envoyer.
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const FROM_EMAIL = env('TESTS_FROM_EMAIL') || env('WELCOME_FROM_EMAIL') || 'Handyra <onboarding@resend.dev>'
const REPLY_TO = env('WELCOME_REPLY_TO', 'contact@handyra.app')
const WHATSAPP = env('WHATSAPP_NUMBER', '+229 01 98 39 75 24')
const PORTAL_URL = env('PORTAL_URL', 'https://staging.handyra.app').replace(/\/$/, '')

const NAVY = '#1e3a5f'
const esc = (s: string) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const phone = (s: string) => s.replace(/[^0-9]/g, '')
const first = (n?: string) => (n ?? '').trim().split(' ')[0]

function shell(o: { preheader: string; title: string; body: string; cta: string; ctaUrl: string; foot: string }) {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#F4F6F9;font-family:Arial,sans-serif;">
<div style="display:none;font-size:1px;color:#F4F6F9;line-height:1px;max-height:0;opacity:0;overflow:hidden;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6F9;"><tr><td align="center" style="padding:28px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;box-shadow:0 2px 12px rgba(15,27,45,0.06);">
<tr><td style="background:${NAVY};padding:26px 32px;"><div style="font-size:18px;font-weight:700;color:#FFFFFF;letter-spacing:-0.2px;">Handyra</div><div style="font-size:12px;color:rgba(255,255,255,0.7);margin-top:2px;">Programme de tests · Version 1.0.0</div></td></tr>
<tr><td style="padding:28px 32px 8px 32px;"><h1 style="font-size:22px;font-weight:700;color:#0F1B2D;margin:0 0 12px 0;line-height:1.3;">${esc(o.title)}</h1>${o.body}</td></tr>
<tr><td align="center" style="padding:12px 32px 8px 32px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:12px;background:${NAVY};"><a href="${o.ctaUrl}" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">${esc(o.cta)}</a></td></tr></table></td></tr>
<tr><td style="padding:16px 32px 24px 32px;"><div style="font-size:12px;line-height:18px;color:#64748B;text-align:center;">${o.foot}</div></td></tr>
<tr><td style="padding:0 32px;"><div style="height:1px;background:#E3E8EF;"></div></td></tr>
<tr><td style="padding:20px 32px 28px 32px;"><div style="font-size:12px;line-height:18px;color:#64748B;"><strong style="color:#334155;">Besoin d'aide ?</strong><br>WhatsApp : <a href="https://wa.me/${phone(WHATSAPP)}" style="color:${NAVY};text-decoration:none;">${esc(WHATSAPP)}</a><br>Ou répondez simplement à cet e-mail.</div></td></tr>
<tr><td style="background:#F8FAFC;padding:18px 32px;text-align:center;"><div style="font-size:13px;color:#334155;">À très vite,<br><strong style="color:#0F1B2D;">L'équipe Handyra</strong></div><div style="font-size:10px;color:#94A3B8;margin-top:12px;line-height:16px;">Vous recevez cet e-mail car vous participez aux tests de Handyra.<br>Handyra · Cotonou, Bénin</div></td></tr>
</table></td></tr></table></body></html>`
}


const plural = (n: number, a: string, b: string) => `${n} ${n > 1 ? b : a}`

function reminderMail(p: any) {
  const n = first(p.name)
  const start = p.done === 0
  const link = `${PORTAL_URL}/join/${p.token}`
  const off = `${PORTAL_URL}/join/${p.token}?relances=off`
  const left = plural(p.pending, 'test', 'tests')
  const time = p.minutes ? ` (environ ${p.minutes} min)` : ''
  const subject = start ? `${n ? n + ', ' : ''}vos tests Handyra vous attendent` : `Il vous reste ${left} à terminer sur Handyra`
  const lead = start
    ? 'Nous n\'avons pas encore eu la chance de vous voir dans l\'application. Quand vous avez quelques minutes, votre avis nous aiderait beaucoup.'
    : p.newCount > 0
      ? `Merci pour votre aide jusqu\'ici ! ${plural(p.newCount, 'nouveau test est', 'nouveaux tests sont')} disponible${p.newCount > 1 ? 's' : ''}, et il vous reste ${left}${time}.`
      : `Merci pour votre aide jusqu\'ici ! Il vous reste ${left}${time}. Vous pouvez reprendre exactement où vous vous êtes arrêté(e).`
  const titles: string[] = p.titles || []
  const more = p.pending - titles.length
  const list = titles.length
    ? `<div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1.2px;margin:0 0 10px 0;">À faire</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${titles.map((t) => `<tr><td style="padding:0 0 8px 0;"><div style="background:#F4F6F9;border-radius:12px;padding:11px 14px;font-size:14px;color:#0F1B2D;">${esc(t)}</div></td></tr>`).join('')}</table>${more > 0 ? `<div style="font-size:13px;color:#64748B;margin:2px 0 0 0;">… et ${plural(more, 'autre', 'autres')}</div>` : ''}` : ''
  const body = `<p style="font-size:14px;line-height:22px;color:#334155;margin:0 0 18px 0;">${n ? `Bonjour ${esc(n)},<br><br>` : ''}${esc(lead)}</p>${list}
<p style="font-size:13px;line-height:20px;color:#64748B;margin:16px 0 0 0;">Rien d\'urgent : avancez à votre rythme, même un seul test nous aide.</p>`
  const text = `${n ? `Bonjour ${n},\n\n` : ''}${lead}\n\n${titles.map((t) => `• ${t}`).join('\n')}${more > 0 ? `\n… et ${plural(more, 'autre', 'autres')}` : ''}\n\nReprendre : ${link}\n\nNe plus recevoir ces rappels : ${off}\n\nL'équipe Handyra`
  return {
    subject, text,
    html: shell({ preheader: start ? 'Quelques minutes suffisent pour commencer.' : `Il vous reste ${left}.`, title: start ? 'Prêt(e) à commencer ?' : 'On reprend ?', body,
      cta: start ? 'Commencer mes tests' : 'Reprendre mes tests', ctaUrl: link,
      foot: `Vous ne recevez qu'un rappel tous les 3 jours environ, et seulement s'il vous reste des tests.<br><a href="${off}" style="color:#64748B;">Ne plus recevoir ces rappels</a>` }),
  }
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!env('NOTIFY_SECRET') || req.headers.get('x-notify-secret') !== env('NOTIFY_SECRET')) return new Response('Forbidden', { status: 403 })
  const qs = new URL(req.url).searchParams
  const dry = qs.get('dry') === '1'
  const reportOnly = qs.get('report') === '1'
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
  const { data, error } = reportOnly ? { data: [], error: null } : await db.rpc('reminders_due')
  if (error) { console.error('[reminders]', error); return new Response(error.message, { status: 500 }) }
  const list = (data as any[]) ?? []
  if (dry) return new Response(JSON.stringify(list.map((p) => ({ email: p.email, done: p.done, pending: p.pending }))), { headers: { 'Content-Type': 'application/json' } })
  let sent = 0, failed = 0
  for (const p of list) {
    const mail = reminderMail(p)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM_EMAIL, to: [p.email], reply_to: REPLY_TO, ...mail }),
    })
    const ok = res.ok; ok ? sent++ : failed++
    await db.rpc('reminders_mark', { p_tester: p.testerId, p_kind: p.done === 0 ? 'START' : 'CONTINUE', p_pending: p.pending, p_status: ok ? 'SENT' : 'FAILED', p_error: ok ? null : await res.text() })
    await new Promise((r) => setTimeout(r, 600))
  }
  // Bilan à l'admin : qui a été relancé, et qui a repris après un rappel
  const adminTo = env('ADMIN_NOTIFY_EMAIL', 'azonezechiel7@gmail.com')
  if (adminTo && (reportOnly || sent + failed > 0)) {
    const { data: rep } = await db.rpc('reminders_report')
    const all = (rep as any[]) ?? []
    const back = all.filter((x) => x.responded), silent = all.filter((x) => !x.responded)
    const row = (x: any) => `<li style="margin:0 0 6px 0;"><strong>${esc(x.name)}</strong> — ${x.count} rappel${x.count > 1 ? 's' : ''}, ${x.done} terminé${x.done > 1 ? 's' : ''}, ${x.pending} restant${x.pending > 1 ? 's' : ''}</li>`
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0F1B2D;line-height:21px;max-width:560px;">
<h2 style="margin:0 0 10px 0;">${reportOnly ? 'Bilan des rappels testeurs' : `Rappels envoyés : ${sent}${failed ? ` (échecs : ${failed})` : ''}`}</h2>
${reportOnly ? '' : `<p style="margin:0 0 6px 0;"><strong>Relancés aujourd'hui</strong></p><ul style="padding-left:18px;margin:0 0 16px 0;">${list.map((p) => `<li style="margin:0 0 6px 0;">${esc(p.name || p.email)} — ${p.pending} test${p.pending > 1 ? 's' : ''} restant${p.pending > 1 ? 's' : ''}</li>`).join('')}</ul>`}
<p style="margin:0 0 6px 0;"><strong>Ont repris après un rappel (${back.length})</strong></p><ul style="padding-left:18px;margin:0 0 16px 0;">${back.map(row).join('') || '<li>Personne pour le moment</li>'}</ul>
<p style="margin:0 0 6px 0;"><strong>Toujours sans réaction (${silent.length})</strong></p><ul style="padding-left:18px;margin:0 0 16px 0;">${silent.map(row).join('') || '<li>—</li>'}</ul>
<a href="${env('ADMIN_URL', 'https://admin.handyra.app').replace(/\/$/, '')}" style="color:${NAVY};">Ouvrir le dashboard</a></div>`
    await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM_EMAIL, to: [adminTo], subject: reportOnly ? `Bilan rappels testeurs : ${back.length} ont repris, ${silent.length} sans réaction` : `Rappels testeurs : ${sent} envoyé${sent > 1 ? 's' : ''}, ${back.length} ont repris`, html }) })
  }
  return new Response(JSON.stringify({ candidates: list.length, sent, failed }), { headers: { 'Content-Type': 'application/json' } })
})
