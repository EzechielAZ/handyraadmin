// Mesure d'audience anonyme du dashboard : pages vues uniquement (pas de clics, pas d'identité admin).
import { supabase } from './supabase'

const session = () => {
  try {
    let s = sessionStorage.getItem('hs')
    if (!s) { s = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('hs', s) }
    return s
  } catch { return null }
}

export const trackView = (path) => {
  try {
    if (import.meta.env.DEV || /^(localhost|127\.)/.test(location.hostname)) return
    if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return
    const w = window.innerWidth
    supabase.rpc('track_event', {
      p_site: 'admin', p_kind: 'view', p_path: path, p_label: null, p_referrer: null,
      p_device: w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop', p_lang: (navigator.language || '').slice(0, 5), p_session: session(),
    }).then(() => {}, () => {})
  } catch { /* la mesure ne doit jamais gêner */ }
}
