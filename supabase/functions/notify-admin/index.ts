// Edge Function : notify-admin — e-mail à l'équipe lors d'un événement majeur des tests.
// Appelée par les triggers Postgres (pg_net) avec l'en-tête x-notify-secret. Déployer avec --no-verify-jwt.
// Secrets : RESEND_API_KEY, NOTIFY_SECRET, ADMIN_NOTIFY_EMAIL (défaut azonezechiel7@gmail.com),
// TESTS_FROM_EMAIL | WELCOME_FROM_EMAIL, ADMIN_URL (défaut https://admin.handyra.app).
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const TO = env('ADMIN_NOTIFY_EMAIL', 'azonezechiel7@gmail.com')
const FROM = env('TESTS_FROM_EMAIL') || env('WELCOME_FROM_EMAIL') || 'Handyra <onboarding@resend.dev>'
const ADMIN = env('ADMIN_URL', 'https://admin.handyra.app').replace(/\/$/, '')
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

type Mail = { tag?: string; subject: string; lead: string; rows: [string, unknown][]; quote?: string; tone: string; path: string; cta: string }

const EV: Record<string, [string, string, string]> = {
  signup: ['🆕', 'Nouvelle inscription', '#16A34A'], first_open: ['🚀', 'Première ouverture de l\'app', '#16A34A'], login: ['🔓', 'Connexion', '#2563EB'],
  logout: ['🔒', 'Déconnexion', '#64748B'], app_left: ['👋', 'App quittée', '#64748B'], mission_created: ['📋', 'Nouvelle mission', '#7C3AED'],
  first_task: ['🏁', 'Première mission', '#F59E0B'], search: ['🔎', 'Nouvelle recherche', '#0891B2'], wallet_deposit: ['💰', 'Portefeuille rechargé', '#16A34A'],
  kyc_submitted: ['🪪', 'KYC soumis', '#2563EB'], dispute: ['⚠️', 'Litige / signalement', '#DC2626'], subscription_paid: ['⭐', 'Abonnement payé', '#7C3AED'],
}
const hhmm = (iso: string) => { try { return new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Porto-Novo', hour: '2-digit', minute: '2-digit' }) } catch { return '' } }

function build(kind: string, d: any): Mail | null {
  const camp = ['Campagne', d.campaign] as [string, unknown]
  switch (kind) {
    case 'ACTIVITY': { const [icon, label, tone] = EV[d.event] ?? ['🔔', 'Activité', '#1e3a5f']
      return { tag: 'Handyra · Activité', tone, subject: `${icon} ${label} · ${d.who}`, lead: d.summary ?? '', rows: Object.entries(d.details ?? {}) as [string, unknown][], path: d.path || '/users', cta: 'Ouvrir le dashboard' } }
    case 'ACTIVITY_DIGEST': { const items: any[] = d.items ?? []
      return { tag: 'Handyra · Activité', tone: '#1e3a5f', subject: `🔔 ${items.length} événement${items.length > 1 ? 's' : ''} d'activité`, lead: 'Résumé des dernières minutes.',
        rows: items.map((x) => { const e = EV[x.event] ?? ['🔔', String(x.event), '']; return [`${hhmm(x.at)} ${e[0]} ${e[1]}`, `${x.who} — ${x.summary}`] as [string, unknown] }), path: '/users', cta: 'Ouvrir le dashboard' } }
    case 'TESTER_JOINED': return { tone: '#16A34A', subject: `🟢 ${d.name || d.email} a rejoint les tests`, lead: 'Un testeur vient d\'ouvrir son lien pour la première fois.',
      rows: [['Testeur', d.name || d.email], ['Téléphone', [d.device, d.os].filter(Boolean).join(' · ') || '—'], camp], path: `/tests/campaigns/${d.campaignId}`, cta: 'Voir la campagne' }
    case 'TESTER_COMPLETED': return { tone: '#2563EB', subject: `✅ ${d.tester} a terminé tous ses scénarios (${d.passed}/${d.total} réussis)`, lead: 'Un testeur n\'a plus aucun scénario en attente.',
      rows: [['Testeur', d.tester], ['Réussis', d.passed], ['Échoués', d.failed], ['Bloqués', d.blocked], ['Ignorés', d.skipped], camp], path: `/tests/campaigns/${d.campaignId}`, cta: 'Voir la campagne' }
    case 'RUN_FAILED': return { tone: d.status === 'BLOCKED' ? '#D97706' : '#DC2626', subject: `${d.status === 'BLOCKED' ? '⛔ Bloqué' : '❌ Échec'} · ${d.scenario}`,
      lead: `${d.tester} signale un scénario ${d.status === 'BLOCKED' ? 'bloqué' : 'en échec'}.`, rows: [['Scénario', d.scenario], ['Priorité', d.priority], ['Testeur', d.tester], ['Téléphone', d.device || '—'], camp],
      quote: d.note, path: `/tests/campaigns/${d.campaignId}`, cta: 'Voir la campagne' }
    case 'FINDING_NEW': return { tone: d.severity === 'BLOCKER' || d.severity === 'CRITICAL' ? '#DC2626' : '#7C3AED', subject: `🐞 Nouveau retour ${d.code}${d.severity ? ` (${d.severity})` : ''} · ${d.title}`,
      lead: `${d.tester} a envoyé un retour.`, rows: [['Réf.', d.code], ['Type', d.type], ['Sévérité', d.severity || '—'], ['Testeur', d.tester], camp], quote: d.description, path: '/tests/findings', cta: 'Ouvrir les retours' }
    case 'FEEDBACK_NEW': return { tone: '#F59E0B', subject: `⭐ Avis ${d.kindLabel} de ${d.tester} : ${d.rating}/5`, lead: `Avis après ${d.doneCount} scénario(s) terminé(s).`,
      rows: [['Testeur', d.tester], ['Note', `${d.rating}/5`], camp], quote: [d.liked && `👍 ${d.liked}`, d.improve && `👎 ${d.improve}`, d.suggestions && `💡 ${d.suggestions}`].filter(Boolean).join('\n\n') || undefined,
      path: `/tests/campaigns/${d.campaignId}?tab=feedback`, cta: 'Voir les avis' }
    case 'STEP_REPLY': return { tone: '#0891B2', subject: `💬 ${d.tester} a répondu · ${d.code}, étape ${d.position}`, lead: d.title,
      rows: [['Scénario', d.code], ['Étape', d.position], ['Testeur', d.tester]], quote: d.message, path: `/tests/campaigns/${d.campaignId}`, cta: 'Ouvrir la campagne' }
    case 'FINDING_COMMENT': return { tone: '#0891B2', subject: `💬 ${d.tester} a répondu sur ${d.code}`, lead: d.title,
      rows: [['Réf.', d.code], ['Testeur', d.tester]], quote: d.message, path: '/tests/findings', cta: 'Ouvrir la conversation' }
  }
  return null
}

function html(m: Mail) {
  const rows = m.rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;font-size:13px;color:#64748B;white-space:nowrap;">${esc(k)}</td><td style="padding:6px 0;font-size:14px;color:#0F1B2D;font-weight:600;">${esc(v)}</td></tr>`).join('')
  const q = m.quote ? `<div style="background:#F4F6F9;border-radius:12px;padding:14px 16px;margin:16px 0 0;font-size:14px;line-height:21px;color:#0F1B2D;white-space:pre-wrap;">${esc(m.quote)}</div>` : ''
  return `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#F4F6F9;font-family:Arial,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 16px;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border-radius:16px;overflow:hidden;">
<tr><td style="height:5px;background:${m.tone};font-size:0;">&nbsp;</td></tr>
<tr><td style="padding:24px 28px 8px;"><div style="font-size:11px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:1.2px;">${esc(m.tag || 'Handyra · Tests de validation')}</div>
<h1 style="font-size:19px;line-height:1.35;color:#0F1B2D;margin:8px 0 6px;">${esc(m.subject)}</h1><p style="font-size:14px;color:#475569;margin:0 0 14px;">${esc(m.lead)}</p>
<table cellpadding="0" cellspacing="0">${rows}</table>${q}</td></tr>
<tr><td style="padding:20px 28px 28px;"><a href="${ADMIN}${m.path}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">${esc(m.cta)}</a></td></tr>
</table></td></tr></table></body></html>`
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  if (!env('NOTIFY_SECRET') || req.headers.get('x-notify-secret') !== env('NOTIFY_SECRET')) return new Response('Forbidden', { status: 403 })
  try {
    const { kind, data } = await req.json()
    const m = build(kind, data ?? {})
    if (!m) return new Response('Unknown kind', { status: 400 })
    const text = `${m.subject}\n\n${m.lead}\n\n${m.rows.map(([k, v]) => `${k} : ${v ?? '—'}`).join('\n')}${m.quote ? `\n\n${m.quote}` : ''}\n\n${ADMIN}${m.path}`
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [TO], subject: m.subject, html: html(m), text }),
    })
    if (!res.ok) { console.error('[notify-admin] Resend', await res.text()); return new Response('Resend error', { status: 502 }) }
    return new Response('ok')
  } catch (e) { console.error('[notify-admin]', e); return new Response('Error', { status: 500 }) }
})
