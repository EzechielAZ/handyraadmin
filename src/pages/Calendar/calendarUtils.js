export const DAY_MS = 86400000
export const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const addMonths = (d, n) => { const x = new Date(d); x.setDate(1); x.setMonth(x.getMonth() + n); return x }
export const startOfWeek = (d) => { const x = startOfDay(d); const dow = (x.getDay() + 6) % 7; return addDays(x, -dow) }   // lundi
export const dayKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
export const sameDay = (a, b) => dayKey(a) === dayKey(b)
export const isToday = (d) => sameDay(d, new Date())

export const rangeFor = (view, anchor) => {
  if (view === 'month') { const from = startOfWeek(new Date(anchor.getFullYear(), anchor.getMonth(), 1)); return { from, to: addDays(from, 42) } }
  if (view === 'week') { const from = startOfWeek(anchor); return { from, to: addDays(from, 7) } }
  if (view === 'day') { const from = startOfDay(anchor); return { from, to: addDays(from, 1) } }
  const from = startOfDay(anchor); return { from, to: addDays(from, 14) }
}
export const shift = (view, anchor, dir) => {
  if (view === 'month') return addMonths(anchor, dir)
  if (view === 'week') return addDays(anchor, 7 * dir)
  if (view === 'day') return addDays(anchor, dir)
  return addDays(anchor, 14 * dir)
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
export const fmtTime = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
export const fmtDayLong = (d) => cap(new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))
export const fmtDayShort = (d) => cap(new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }))
export const weekdayShort = (d) => cap(new Date(d).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', ''))

export const titleFor = (view, anchor) => {
  if (view === 'month') return cap(anchor.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))
  if (view === 'day') return fmtDayLong(anchor) + ` ${anchor.getFullYear()}`
  const { from, to } = rangeFor(view, anchor)
  const end = addDays(to, -1)
  const a = from.toLocaleDateString('fr-FR', { day: 'numeric', month: from.getMonth() === end.getMonth() ? undefined : 'short' })
  const b = end.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  return `${a} – ${b}`
}

/* Regroupe par jour local */
export const groupByDay = (items) => {
  const map = new Map()
  for (const it of items) { const k = dayKey(it.at); if (!map.has(k)) map.set(k, []); map.get(k).push(it) }
  return map
}

/* Disposition des événements qui se chevauchent (grille horaire).
   Un groupe qui exigerait plus de `maxLanes` colonnes est regroupé en une « pile » cliquable (liste complète). */
export const layoutDay = (items, { slotMin = 45, maxLanes = 3 } = {}) => {
  const evs = items.map((it) => { const d = new Date(it.at); const start = d.getHours() * 60 + d.getMinutes(); return { it, start, end: start + slotMin } })
    .sort((a, b) => a.start - b.start)
  const events = []; const stacks = []
  let cluster = []; let clusterEnd = -1
  const flush = () => {
    const lanes = []
    cluster.forEach((e) => {
      let i = lanes.findIndex((end) => end <= e.start)
      if (i === -1) { i = lanes.length; lanes.push(0) }
      lanes[i] = e.end; e.lane = i
    })
    if (lanes.length > maxLanes) {
      stacks.push({ start: Math.min(...cluster.map((e) => e.start)), end: Math.max(...cluster.map((e) => e.end)), items: cluster.map((e) => e.it) })
    } else {
      cluster.forEach((e) => { e.lanes = lanes.length; events.push(e) })
    }
    cluster = []
  }
  for (const e of evs) { if (cluster.length && e.start >= clusterEnd) { flush(); clusterEnd = -1 } cluster.push(e); clusterEnd = Math.max(clusterEnd, e.end) }
  if (cluster.length) flush()
  return { events, stacks }
}

export const relDay = (iso) => {
  const d = startOfDay(iso); const t = startOfDay(new Date()); const n = Math.round((d - t) / DAY_MS)
  if (n === 0) return "Aujourd'hui"; if (n === 1) return 'Demain'; if (n === -1) return 'Hier'
  return cap(new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', ''))
}
