import { useState, useCallback } from 'react'

// Onglet actif conservé au rafraîchissement (sessionStorage, même convention que Missions/Paiements/Signalements).
export const usePersistedTab = (key, defaultTab, allowed) => {
  const [tab, setTabState] = useState(() => {
    try {
      const t = sessionStorage.getItem(key)
      return t && (!allowed || allowed.includes(t)) ? t : defaultTab
    } catch { return defaultTab }
  })
  const setTab = useCallback((id) => {
    setTabState(id)
    try { sessionStorage.setItem(key, id) } catch { /* stockage indisponible */ }
  }, [key])
  return [tab, setTab]
}
export default usePersistedTab
