import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { WifiOff, Wifi, Gauge, Loader } from 'lucide-react'
import { useNetworkStatus } from '../../hooks/useNetworkStatus'
import styles from './NetworkManager.module.css'

/**
 * Gestionnaire réseau global : informe quand la connexion est perdue, lente ou rétablie,
 * puis rafraîchit les données au retour. À monter une seule fois (main.jsx), valable dashboard + portails.
 */
export const NetworkManager = () => {
  const { status, recheck } = useNetworkStatus()
  const qc = useQueryClient()
  const prev = useRef(status)
  const [banner, setBanner] = useState(null) // 'offline' | 'back' | 'slow' | null
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    const was = prev.current
    prev.current = status
    if (status === 'offline') setBanner('offline')
    else if (was === 'offline') {
      setBanner('back')
      qc.resumePausedMutations?.(); qc.invalidateQueries() // recharge les données au retour
      const t = setTimeout(() => setBanner(null), 3200)
      return () => clearTimeout(t)
    } else if (status === 'slow') {
      setBanner('slow')
      const t = setTimeout(() => setBanner(null), 5000)
      return () => clearTimeout(t)
    } else setBanner(null)
  }, [status, qc])

  const retry = async () => { setChecking(true); await recheck(); setChecking(false) }
  if (!banner) return null
  const M = {
    offline: { icon: WifiOff, title: 'Vous êtes hors ligne', text: 'Vos actions seront disponibles dès le retour du réseau.' },
    back:    { icon: Wifi,    title: 'Connexion rétablie',    text: 'Les données sont en cours de mise à jour.' },
    slow:    { icon: Gauge,   title: 'Connexion lente',       text: 'Le chargement peut prendre plus de temps.' },
  }[banner]
  const Icon = M.icon
  return (
    <div className={styles.host} role="status" aria-live="polite">
      <div className={`${styles.pill} ${styles[banner]}`} key={banner}>
        <span className={styles.ico}><Icon size={16} /></span>
        <span className={styles.txt}><b>{M.title}</b><span>{M.text}</span></span>
        {banner === 'offline' && (
          <button type="button" className={styles.btn} onClick={retry} disabled={checking}>
            {checking ? <Loader size={14} className={styles.spin} /> : 'Réessayer'}
          </button>)}
      </div>
    </div>
  )
}
export default NetworkManager
