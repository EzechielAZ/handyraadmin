import { useEffect, useRef, useState } from 'react'

// Passe à true (une seule fois) quand l'élément approche de l'écran : sert à différer les requêtes et les images.
export const useInView = (margin = '200px') => {
  const ref = useRef(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (seen || !ref.current) return undefined
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: margin })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [seen, margin])
  return [ref, seen]
}
export default useInView
