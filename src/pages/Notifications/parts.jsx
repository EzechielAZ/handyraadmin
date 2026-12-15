import { useState } from 'react'
import { useInView } from '../../hooks/useInView'
import { LOGO_URL } from '../../components/layout/Sidebar'
import { SAMPLE } from './notifConfig'
import s from './Notifications.module.css'

/** Bloc dont les requêtes ne démarrent que lorsqu'il approche de l'écran : children(enabled). */
export const LazyBlock = ({ title, hint, height = 120, children }) => {
  const [ref, seen] = useInView()
  return (
    <section className={s.sec} ref={ref}>
      {(title || hint) && <div className={s.secHead}>{title && <h3>{title}</h3>}{hint && <span className={s.muted}>{hint}</span>}</div>}
      {seen ? children(true) : <div className={s.sk} style={{ height }} aria-busy="true" />}
    </section>
  )
}

/** Image à chargement différé avec fondu à l'apparition. */
export const LazyImg = ({ src, alt = '', className = '' }) => {
  const [ok, setOk] = useState(false)
  const [bad, setBad] = useState(false)
  if (!src || bad) return null
  return <img src={src} alt={alt} loading="lazy" decoding="async" className={className} data-ready={ok ? '1' : undefined} onLoad={() => setOk(true)} onError={() => setBad(true)} />
}

export const Skeleton = ({ h = 100 }) => <div className={s.sk} style={{ height: h }} aria-busy="true" />
export const ErrorBox = ({ q }) => (
  <div className={s.err}><strong>Erreur :</strong> {q.error?.message || 'Chargement impossible'} <button type="button" className={s.chip} onClick={() => q.refetch()}>Réessayer</button></div>
)

/** Aperçu d'une notification push : réduite (pastille ronde à droite, comme sur le téléphone) ou dépliée (grande image). */
export const PushPreview = ({ image, title, body }) => {
  const [open, setOpen] = useState(false)
  return (
    <div className={s.pvBox}>
      <div className={s.phone} aria-label="Aperçu de la notification">
        <div className={s.phoneTime}>09:41</div>
        <div className={s.push}>
          <div className={s.pushTop}><img src={LOGO_URL} alt="" />HANDYRA · maintenant</div>
          <div className={s.pushRow}>
            <div className={s.pushTxt}><b>{title || SAMPLE.title}</b><p>{body || SAMPLE.body}</p></div>
            {image && !open && <img className={s.pushRound} src={image} alt="" />}
          </div>
          {image && open && <img className={s.pushImg} src={image} alt="" />}
        </div>
        {image && (
          <div className={s.pvSeg}>
            <div className={s.seg} role="group" aria-label="Affichage">
              <button type="button" aria-pressed={!open} onClick={() => setOpen(false)}>Réduite</button>
              <button type="button" aria-pressed={open} onClick={() => setOpen(true)}>Dépliée</button>
            </div>
          </div>)}
      </div>
    </div>
  )
}
