// Edge Function : send-role-email — e-mail à un utilisateur quand un rôle lui est attribué ou retiré.
// Appelée depuis le dashboard par un admin connecté (JWT) ; droits vérifiés en base (admin.role_notify_prepare).
// Secrets : RESEND_API_KEY (+ TESTS_FROM_EMAIL | WELCOME_FROM_EMAIL, WELCOME_REPLY_TO, ADMIN_URL).
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const FROM = env('TESTS_FROM_EMAIL') || env('WELCOME_FROM_EMAIL') || 'Handyra <onboarding@resend.dev>'
const REPLY_TO = env('WELCOME_REPLY_TO', 'contact@handyra.app')
const ADMIN = env('ADMIN_URL', 'https://admin.handyra.app').replace(/\/$/, '')
const NAVY = '#1e3a5f'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const first = (n?: string) => (n ?? '').trim().split(' ')[0]
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Africa/Porto-Novo', day: 'numeric', month: 'long', year: 'numeric' })

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const auth = req.headers.get('Authorization')
  if (!auth) return json({ error: 'Non authentifié' }, 401)
  try {
    const { eventId, adminId } = await req.json()
    if (!eventId || !adminId) return json({ error: 'Paramètres invalides' }, 400)
    const db = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
    const { data: p, error: pErr } = await db.schema('admin').rpc('role_notify_prepare', { p_admin_id: adminId, p_event_id: eventId })
    if (pErr) return json({ error: pErr.message }, 403)
    if (p?.skipped) return json({ skipped: p.skipped })

    const m = mail(p)
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [p.to], reply_to: REPLY_TO, ...m }),
    })
    const out = await res.json().catch(() => ({}))
    await db.schema('admin').rpc('role_notify_result', { p_admin_id: adminId, p_event_id: eventId, p_status: res.ok ? 'SENT' : 'FAILED', p_provider: out?.id ?? null, p_error: res.ok ? null : JSON.stringify(out) })
    if (!res.ok) { console.error('[send-role-email] Resend:', out); return json({ error: 'Envoi impossible', detail: out }, 502) }
    return json({ sent: true })
  } catch (e) {
    console.error('[send-role-email]', e)
    return json({ error: e instanceof Error ? e.message : 'Erreur serveur' }, 500)
  }
})

const para = (t: string) => `<p style="font-size:14px;line-height:22px;color:#334155;margin:0 0 14px;">${t}</p>`
const box = (t: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;"><tr><td style="background:#F4F6F9;border-radius:14px;padding:14px 16px;font-size:14px;line-height:22px;color:#0F1B2D;">${t}</td></tr></table>`

function shell(o: { preheader: string; title: string; body: string; cta?: { label: string; url: string }; foot?: string }) {
  const cta = o.cta ? `<tr><td align="center" style="padding:8px 32px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td align="center" style="border-radius:12px;background:${NAVY};"><a href="${o.cta.url}" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">${esc(o.cta.label)}</a></td></tr></table></td></tr>` : ''
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:#F4F6F9;font-family:Arial,sans-serif;"><div style="display:none;font-size:1px;color:#F4F6F9;line-height:1px;max-height:0;opacity:0;overflow:hidden;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;">
<tr><td style="background:${NAVY};padding:26px 32px;"><div style="font-size:18px;font-weight:700;color:#FFFFFF;">Handyra</div><div style="font-size:12px;color:rgba(255,255,255,0.7);margin-top:2px;">Équipe &amp; rôles</div></td></tr>
<tr><td style="padding:28px 32px 8px;"><h1 style="font-size:22px;font-weight:700;color:#0F1B2D;margin:0 0 14px;line-height:1.3;">${esc(o.title)}</h1>${o.body}</td></tr>${cta}
<tr><td style="padding:16px 32px 22px;"><div style="font-size:12px;line-height:18px;color:#64748B;text-align:center;">${o.foot ?? ''}</div></td></tr>
<tr><td style="background:#F8FAFC;padding:18px 32px;text-align:center;"><div style="font-size:13px;color:#334155;">Cordialement,<br><strong style="color:#0F1B2D;">L'équipe Handyra</strong></div><div style="font-size:10px;color:#94A3B8;margin-top:12px;">Handyra · Cotonou, Bénin</div></td></tr>
</table></td></tr></table></body></html>`
}

function mail(p: any) {
  const n = first(p.name), hi = n ? `Bonjour ${esc(n)},<br><br>` : ''
  const by = p.by ? ` par ${esc(p.by)}` : ''
  const access = p.scope === 'ACCESS'
  if (p.kind === 'REVOKE') {
    return {
      subject: `Votre rôle « ${p.role} » sur Handyra a pris fin`,
      html: shell({ preheader: `Le rôle « ${p.role} » ne vous est plus attribué.`, title: 'Votre rôle a pris fin',
        body: para(`${hi}Le rôle <strong>${esc(p.role)}</strong> ne vous est plus attribué sur Handyra${by}.`)
          + para(access ? 'Votre accès au dashboard d\'administration est désormais désactivé.' : 'Merci pour votre contribution jusqu\'ici.')
          + para('Si vous pensez qu\'il s\'agit d\'une erreur, répondez simplement à cet e-mail.'),
        foot: '' }),
      text: `${n ? `Bonjour ${n},\n\n` : ''}Le rôle « ${p.role} » ne vous est plus attribué sur Handyra${p.by ? ` par ${p.by}` : ''}.\n\nSi vous pensez qu'il s'agit d'une erreur, répondez à cet e-mail.\n\nL'équipe Handyra`,
    }
  }
  const exp = p.expiresAt ? `<br>Valable jusqu'au <strong>${esc(fmtDate(p.expiresAt))}</strong>.` : ''
  const note = p.note ? `<br><span style="color:#64748B;">Précision : ${esc(p.note)}</span>` : ''
  const body = para(`${hi}Vous avez reçu un nouveau rôle sur Handyra${by} :`)
    + box(`<strong style="font-size:16px;">${esc(p.role)}</strong><br>${esc(p.description)}${exp}${note}`)
    + (access
      ? para('Vous pouvez désormais vous connecter au dashboard avec <strong>l\'adresse e-mail de votre compte Handyra</strong>. Ce rôle vous donne accès à des informations d\'utilisateurs : elles sont confidentielles, ne partagez jamais vos identifiants et ne les utilisez que pour votre mission.')
      + para('<strong>Vérification en deux étapes obligatoire</strong> : à votre première connexion, le dashboard vous demandera d\'activer une application d\'authentification (Google Authenticator, Authy…). Prévoyez votre téléphone.')
      : para('Ce rôle est une marque de confiance : il ne vous donne pas d\'accès supplémentaire à l\'application. L\'équipe reviendra vers vous pour préciser ce qu\'on attend de vous.'))
  return {
    subject: `Nouveau rôle sur Handyra : ${p.role}`,
    html: shell({ preheader: `Vous êtes désormais « ${p.role} » sur Handyra.`, title: `Bienvenue dans le rôle « ${p.role} »`, body,
      cta: access ? { label: 'Ouvrir le dashboard', url: ADMIN } : undefined,
      foot: 'Une question ? Répondez simplement à cet e-mail.' }),
    text: `${n ? `Bonjour ${n},\n\n` : ''}Vous avez reçu un nouveau rôle sur Handyra${p.by ? ` par ${p.by}` : ''} : ${p.role}.\n${p.description}\n${p.expiresAt ? `Valable jusqu'au ${fmtDate(p.expiresAt)}.\n` : ''}${access ? `\nConnectez-vous sur ${ADMIN} avec l'e-mail de votre compte ; la vérification en deux étapes (application d'authentification) est obligatoire dès la première connexion. Ces informations sont confidentielles.\n` : ''}\nL'équipe Handyra`,
  }
}
