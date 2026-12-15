// Rendu des modèles côté navigateur (mêmes règles que le serveur) et outils d'édition des variables.
export const money = (n) => `${String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} F`

export const render = (tpl, ex, orig) => (tpl || '').replace(/\{([a-z_]+)\}/g, (_, k) => {
  if (k === 'titre_original') return orig?.title || `{${k}}`
  if (k === 'message_original') return orig?.body || `{${k}}`
  if (k === 'montant') return ex.amount ? money(ex.amount) : `{${k}}`
  return ex[k] ?? `{${k}}`
})

// Texte déjà envoyé -> modèle : remet les variables à la place des valeurs réelles (nom, titre de mission, montant…).
export const toTemplate = (text, meta) => {
  let t = text || ''
  if (!meta) return t
  const pairs = []
  for (const [k, v] of Object.entries(meta)) {
    if (/(_id$|_url$|^id$)/.test(k) || (typeof v !== 'string' && typeof v !== 'number')) continue
    const sv = String(v)
    if (k === 'amount') { pairs.push([money(v), 'montant']); pairs.push([sv, 'montant']) } else if (sv.length >= 3) pairs.push([sv, k])
  }
  pairs.sort((a, b) => b[0].length - a[0].length)
  for (const [val, key] of pairs) t = t.split(val).join(`{${key}}`)
  return t
}

const TOKEN = /\{[a-z_]+\}/g
const tokens = (v) => [...v.matchAll(TOKEN)].map((m) => ({ s: m.index, e: m.index + m[0].length }))

/** Les variables se comportent comme un bloc : Retour arrière / Suppr les retirent entières, la sélection les englobe. */
export const atomicKeyDown = (e, value, setValue) => {
  const el = e.target; let a = el.selectionStart, b = el.selectionEnd
  const tk = tokens(value)
  const put = (from, to) => { e.preventDefault(); setValue(value.slice(0, from) + value.slice(to)); requestAnimationFrame(() => { el.setSelectionRange(from, from) }) }
  if (e.key === 'Backspace' || e.key === 'Delete') {
    if (a !== b) { for (const t of tk) { if (t.s < b && t.e > a) { a = Math.min(a, t.s); b = Math.max(b, t.e) } } return a !== el.selectionStart || b !== el.selectionEnd ? put(a, b) : undefined }
    const hit = tk.find((t) => (e.key === 'Backspace' ? t.e === a || (t.s < a && a < t.e) : t.s === a || (t.s < a && a < t.e)))
    if (hit) put(hit.s, hit.e)
    return undefined
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && a === b) { // saisie au milieu d'une variable : on sort du bloc
    const hit = tk.find((t) => t.s < a && a < t.e)
    if (hit) el.setSelectionRange(hit.e, hit.e)
  }
  return undefined
}
