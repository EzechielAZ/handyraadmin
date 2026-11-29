// Actions simulées d'un scénario : stockées dans le texte de l'étape sous forme de balises
//   [[sim:ACTION]]   → bouton « Simuler » affiché au testeur sur cette étape
//   [[onpass:ACTION]] → exécutée automatiquement quand le testeur valide CETTE étape
//   [[after:ACTION]] → exécutée automatiquement quand le testeur valide le scénario entier
export const SIM_ACTIONS = [
  { value: 'ARTISAN_ACCEPT', label: 'L\'artisan accepte la demande', short: 'L\'artisan accepte' },
  { value: 'ARTISAN_ON_WAY', label: 'L\'artisan se met en route', short: 'L\'artisan se met en route' },
  { value: 'ARTISAN_SCAN', label: 'L\'artisan scanne le code (démarrage)', short: 'L\'artisan scanne le code' },
  { value: 'ARTISAN_QUOTE', label: 'L\'artisan envoie un devis', short: 'L\'artisan envoie un devis' },
]
export const simLabel = (v) => SIM_ACTIONS.find((a) => a.value === v)?.label || v

const RE_SIM = /\[\[sim:([A-Z_]+)\]\]/
const RE_AFTER = /\[\[after:([A-Z_]+)\]\]/
const RE_PASS = /\[\[onpass:([A-Z_]+)\]\]/

/** { text, sim, after } : texte sans balises + actions détectées */
export const parseSim = (md = '') => ({
  text: String(md).replace(/\s*\[\[(?:sim|after|onpass):[A-Z_]+\]\]/g, '').trimEnd(),
  sim: RE_SIM.exec(md)?.[1] || '',
  after: RE_AFTER.exec(md)?.[1] || '',
  pass: RE_PASS.exec(md)?.[1] || '',
})

export const buildSim = (text = '', sim = '', after = '', pass = '') =>
  `${String(text).trimEnd()}${sim ? ` [[sim:${sim}]]` : ''}${pass ? ` [[onpass:${pass}]]` : ''}${after ? ` [[after:${after}]]` : ''}`
