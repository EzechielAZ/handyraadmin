/* « Failed to fetch dynamically imported module » : après un déploiement, les fichiers hachés de l'ancienne version
   n'existent plus alors qu'un onglet ouvert les réclame. Un rechargement récupère la nouvelle version. */
const KEY = 'chunk-reload-at'

export const isChunkError = (e) => /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(String(e?.message || e))

/* Recharge au plus une fois toutes les 30 s (évite toute boucle si le problème est réel). Retourne true si rechargé. */
export const reloadOnceForNewVersion = () => {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0)
    if (Date.now() - last < 30_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { /* stockage indisponible : on recharge quand même une fois */ }
  window.location.reload()
  return true
}
