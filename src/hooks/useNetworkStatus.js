import { useEffect, useState, useCallback, useRef } from 'react'

/**
 * État réseau fiable : événements online/offline + vérification réelle (ping) + détection de connexion lente.
 * status : 'online' | 'offline' | 'slow'
 */
const ping = async () => {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 6000)
  try { await fetch(`${window.location.origin}/favicon.svg?_=${Date.now()}`, { method: 'HEAD', cache: 'no-store', signal: ctrl.signal }); return true }
  catch { return false } finally { clearTimeout(t) }
}
const isSlow = () => {
  const c = navigator.connection
  return !!c && (c.saveData || ['slow-2g', '2g'].includes(c.effectiveType))
}

export const useNetworkStatus = () => {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [slow, setSlow] = useState(isSlow())
  const timer = useRef(null)

  const verify = useCallback(async () => { const ok = await ping(); setOnline(ok); return ok }, [])

  useEffect(() => {
    const goOffline = () => setOnline(false)
    const goOnline = () => { verify() }
    const onChange = () => setSlow(isSlow())
    window.addEventListener('offline', goOffline)
    window.addEventListener('online', goOnline)
    navigator.connection?.addEventListener?.('change', onChange)
    // Vérification périodique : détecte les coupures que le navigateur ne signale pas (wifi sans internet)
    timer.current = setInterval(() => { if (document.visibilityState === 'visible') verify() }, 20000)
    const onVisible = () => { if (document.visibilityState === 'visible') verify() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('offline', goOffline); window.removeEventListener('online', goOnline)
      navigator.connection?.removeEventListener?.('change', onChange)
      document.removeEventListener('visibilitychange', onVisible); clearInterval(timer.current)
    }
  }, [verify])

  return { online, slow, status: !online ? 'offline' : slow ? 'slow' : 'online', recheck: verify }
}
