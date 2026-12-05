import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import styles from './UserMapCard.module.css'

const BENIN = [9.3, 2.3]
const TILES = 'https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png'
const ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · © <a href="https://carto.com/attributions">CARTO</a>'
const radius = (n) => Math.min(6 + Math.sqrt(n) * 4, 26)

/** Carte grisée de la répartition des utilisateurs (points agrégés ~1 km). */
export default function UserMapCard({ points }) {
  const host = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const pts = points || []
  const clients = pts.reduce((s, p) => s + p.clients, 0)
  const artisans = pts.reduce((s, p) => s + p.artisans, 0)

  useEffect(() => {
    if (!host.current || map.current) return
    map.current = L.map(host.current, { center: BENIN, zoom: 6, minZoom: 3, zoomControl: true, scrollWheelZoom: false, attributionControl: true })
    L.tileLayer(TILES, { attribution: ATTR, subdomains: 'abcd', maxZoom: 18 }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => { map.current?.remove(); map.current = null }
  }, [])

  useEffect(() => {
    if (!map.current || !layer.current) return
    layer.current.clearLayers()
    pts.forEach((p) => {
      const mostlyArtisans = p.artisans >= p.clients
      L.circleMarker([p.lat, p.lng], {
        radius: radius(p.total), weight: 1.5, color: '#fff', opacity: 1,
        fillColor: mostlyArtisans ? '#14213d' : '#64748b', fillOpacity: 0.78,
      }).bindTooltip(`<b>${p.total}</b> utilisateur${p.total > 1 ? 's' : ''}<br>${p.clients} client${p.clients > 1 ? 's' : ''} · ${p.artisans} artisan${p.artisans > 1 ? 's' : ''}`, { direction: 'top' })
        .addTo(layer.current)
    })
    if (pts.length) map.current.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 11 })
  }, [pts])

  return (
    <div className={styles.card}>
      <div className={styles.head}>
        <div>
          <p className={styles.eyebrow}>Territoire</p>
          <h3 className={styles.title}>Répartition des utilisateurs</h3>
        </div>
        <div className={styles.legend}>
          <span><i className={styles.dotA} />Artisans · {artisans}</span>
          <span><i className={styles.dotC} />Clients · {clients}</span>
        </div>
      </div>
      <div className={styles.mapWrap}>
        <div ref={host} className={styles.map} />
        {!pts.length && <div className={styles.empty}>Aucune position utilisateur disponible</div>}
      </div>
    </div>
  )
}
