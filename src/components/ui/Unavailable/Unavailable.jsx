import React from 'react'
import { WifiOff, Wrench, ShieldOff, Clock, ServerCrash, SearchX, Sparkles } from 'lucide-react'
import styles from './Unavailable.module.css'

/** Variantes prêtes à l'emploi : icône + textes par défaut. Tout reste surchargeable par props. */
const VARIANTS = {
  offline:     { icon: WifiOff,     title: 'Vous êtes hors ligne',          description: 'Vérifiez votre connexion internet. La page se rechargera dès que le réseau sera de retour.' },
  maintenance: { icon: Wrench,      title: 'Maintenance en cours',          description: 'Nous améliorons le service. Tout sera de retour dans quelques instants.' },
  forbidden:   { icon: ShieldOff,   title: 'Accès non autorisé',            description: 'Vous n\'avez pas les droits nécessaires pour consulter cette page.' },
  error:       { icon: ServerCrash, title: 'Service momentanément indisponible', description: 'Un problème est survenu de notre côté. Réessayez dans un instant.' },
  notfound:    { icon: SearchX,     title: 'Page introuvable',              description: 'Cette page n\'existe pas ou a été déplacée.' },
  soon:        { icon: Sparkles,    title: 'Bientôt disponible',            description: 'Cette fonctionnalité arrive prochainement.' },
  expired:     { icon: Clock,       title: 'Lien expiré',                   description: 'Ce lien n\'est plus valide. Demandez-en un nouveau à l\'équipe Handyra.' },
}

/**
 * Page / bloc « indisponible », utilisable partout (page entière ou carte).
 * @param {'offline'|'maintenance'|'forbidden'|'error'|'notfound'|'soon'|'expired'} variant
 * @param {object} props.action          { label, onClick, loading? }  bouton principal
 * @param {object} props.secondaryAction { label, onClick }
 * @param {boolean} fullPage             occupe tout l'écran (true) ou s'intègre dans son conteneur (false)
 * @param {string}  code                 petit libellé technique (ex. « 503 »)
 */
export const Unavailable = ({ variant = 'error', icon, title, description, action, secondaryAction, fullPage = false, code, children, className = '' }) => {
  const v = VARIANTS[variant] || VARIANTS.error
  const Icon = icon || v.icon
  return (
    <div className={[styles.wrap, fullPage ? styles.full : '', className].filter(Boolean).join(' ')} role="status" aria-live="polite">
      <div className={styles.card}>
        <div className={styles.icon}><Icon size={26} strokeWidth={1.7} /></div>
        {code && <div className={styles.code}>{code}</div>}
        <h2 className={styles.title}>{title || v.title}</h2>
        <p className={styles.desc}>{description || v.description}</p>
        {children}
        {(action || secondaryAction) && (
          <div className={styles.actions}>
            {action && <button type="button" className={styles.primary} disabled={action.loading} onClick={action.onClick}>{action.loading ? 'Chargement…' : action.label}</button>}
            {secondaryAction && <button type="button" className={styles.secondary} onClick={secondaryAction.onClick}>{secondaryAction.label}</button>}
          </div>
        )}
      </div>
    </div>
  )
}
export default Unavailable
