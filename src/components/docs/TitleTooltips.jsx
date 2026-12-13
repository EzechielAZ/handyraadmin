/**
 * Remplace les infobulles natives (attribut title) par le tooltip du dashboard,
 * sur les pages Tests, Documentation et Calendrier. Délégation d'événements : aucun composant à modifier.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import styles from './Tooltip.module.css'

export const TitleTooltips = () => {
  const { pathname } = useLocation()
  const [tip, setTip] = useState(null)
  const active = /^\/(tests|docs|calendar)(\/|$)/.test(pathname)

  useEffect(() => {
    if (!active) return
    let cur = null
    const hide = () => {
      if (cur) { if (cur.dataset.tipTitle != null) cur.setAttribute('title', cur.dataset.tipTitle); delete cur.dataset.tipTitle; cur = null }
      setTip(null)
    }
    const over = (e) => {
      const el = e.target.closest?.('[title],[data-tip-title]')
      if (!el || el === cur) return
      hide()
      const text = el.getAttribute('title')
      if (!text) return
      el.dataset.tipTitle = text; el.removeAttribute('title'); cur = el
      const r = el.getBoundingClientRect(); const below = r.top < 100
      setTip({ text, x: Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150), y: below ? r.bottom : r.top, below })
    }
    const out = (e) => { if (cur && !cur.contains(e.relatedTarget)) hide() }
    document.addEventListener('mouseover', over)
    document.addEventListener('mouseout', out)
    document.addEventListener('scroll', hide, true)
    document.addEventListener('mousedown', hide)
    return () => { hide(); document.removeEventListener('mouseover', over); document.removeEventListener('mouseout', out); document.removeEventListener('scroll', hide, true); document.removeEventListener('mousedown', hide) }
  }, [active, pathname])

  if (!tip) return null
  return createPortal(
    <div role="tooltip" className={`${styles.tooltip} ${tip.below ? styles.below : styles.above}`} style={{ left: tip.x, top: tip.y, maxWidth: 280 }}>
      <span className={styles.text}>{tip.text}</span>
    </div>, document.body)
}
export default TitleTooltips
