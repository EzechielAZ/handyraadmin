import { useCallback } from 'react'

// Barre de défilement fine qui n'apparaît que lorsque le curseur approche du bord droit du conteneur
// (zone de 16 px, n'importe où sur la hauteur), ou pendant qu'on la fait glisser.
const ZONE = 16
export const useEdgeScrollbar = () => useCallback((el) => {
  if (!el) return
  const move = (e) => {
    const r = el.getBoundingClientRect()
    el.classList.toggle('edge', e.clientX >= r.right - ZONE)
  }
  const leave = (e) => { if (!e.buttons) el.classList.remove('edge') }
  el.addEventListener('mousemove', move, { passive: true })
  el.addEventListener('mouseleave', leave)
}, [])
export default useEdgeScrollbar
