// Edge Function : onboarding-create-account  (déployer avec le JWT vérifié : `supabase functions deploy onboarding-create-account`)
// Crée le compte de connexion de l'artisan approuvé, son profil, son dossier KYC validé, puis lui envoie le lien pour choisir son mot de passe.
// Secrets : RESEND_API_KEY, TESTS_FROM_EMAIL|WELCOME_FROM_EMAIL, PORTAL_URL (ex. https://staging.handyra.app) + SUPABASE_* (auto).
import { serve } from 'https://deno.land/std@0.208.0/http/server.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

const mail = (name: string, link: string) => `<div style="font-family:Arial,sans-serif;background:#f4f6f9;padding:24px;">
<div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:32px;color:#0F1B2D;line-height:22px;font-size:15px;">
<div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#667085;">Handyra · Artisans</div>
<h1 style="font-size:22px;margin:8px 0 14px;">Bienvenue ${esc(name)}, votre dossier est validé</h1>
<p style="margin:0 0 18px;">Votre compte artisan est prêt. Il ne vous reste qu'à choisir votre mot de passe, puis à vous connecter dans l'application Handyra avec cette adresse e-mail.</p>
<p style="margin:0 0 22px;"><a href="${link}" style="display:inline-block;background:#1e3a5f;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:12px;">Choisir mon mot de passe</a></p>
<p style="margin:0;color:#667085;font-size:13px;">Ce lien est personnel et expire dans quelques heures. S'il a expiré, utilisez « Mot de passe oublié » dans l'application.</p>
</div></div>`

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { candidateId, adminId } = await req.json()
    if (!candidateId || !adminId) return json({ error: 'Paramètres manquants' }, 400)
    const url = env('SUPABASE_URL')
    // 1. L'appelant doit être l'admin connecté (la base lie p_admin_id à la session)
    const userDb = createClient(url, env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const prep = await userDb.schema('admin').rpc('docs_onb_prepare', { p_admin_id: adminId, p_id: candidateId })
    if (prep.error) return json({ error: prep.error.message }, 403)
    const c = prep.data.candidate
    if (!c.email) return json({ error: 'E-mail manquant : impossible de créer un compte de connexion' }, 422)

    const svc = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
    // 2. Compte de connexion (le trigger d'inscription crée la ligne public.users)
    let authId: string | null = null
    const created = await svc.auth.admin.createUser({
      email: c.email, email_confirm: true,
      user_metadata: { profile_type: 'ARTISAN', full_name: c.full_name, phone: c.phone ?? '', email_verified: true, terms_accepted: !!c.consent },
    })
    if (created.error) {
      const { data: u } = await svc.from('users').select('auth_id').ilike('email', c.email).maybeSingle()
      if (!u?.auth_id) return json({ error: created.error.message }, 409)
      authId = u.auth_id
    } else authId = created.data.user.id

    // 3. Profil artisan + KYC validé (idempotent)
    const prov = await svc.schema('admin').rpc('onb_provision', { p_id: candidateId, p_auth_id: authId, p_admin: prep.data.adminUserId })
    if (prov.error) return json({ error: prov.error.message }, 422)
    if (prov.data.status === 'EXISTS') return json({ result: 'EXISTS' })

    // 4. Lien de choix du mot de passe
    const portal = env('PORTAL_URL', 'https://staging.handyra.app').replace(/\/$/, '')
    const link = await svc.auth.admin.generateLink({ type: 'recovery', email: c.email, options: { redirectTo: `${portal}/set-password` } })
    if (link.error) return json({ result: 'CREATED', emailSent: false, warning: link.error.message })
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env('TESTS_FROM_EMAIL') || env('WELCOME_FROM_EMAIL'), to: [c.email], subject: 'Votre compte artisan Handyra est prêt', html: mail(c.full_name, link.data.properties.action_link) }),
    })
    return json({ result: 'CREATED', emailSent: res.ok })
  } catch (e) {
    console.error(e)
    return json({ error: 'Erreur serveur' }, 500)
  }
})
