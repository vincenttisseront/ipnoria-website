/**
 * Animation d'ouverture « Une adresse, toute la chaîne » : données fictives et déroulé.
 * Tout ce qui est montré existe dans la console (version 0.26) : libellés repris de webui/app/i18n,
 * parcours réel (case libre de la grille → formulaire d'adresse prérempli → une transaction A + PTR + réservation DHCP),
 * aucune durée ni volumétrie annoncée. Adresses RFC 1918, domaine exemple.lan, MAC administrée localement (02:…).
 */

export const SHOWCASE = {
  host: 'ddi.exemple.lan',
  network: { cidr: '10.20.20.0/26', prefix: '10.20.20.', vlan: 220, size: 62 },
  poste: { name: 'poste-compta-07', fqdn: 'poste-compta-07.exemple.lan', ip: '10.20.20.42', octet: 42, mac: '02:5e:3a:91:c4:07' },
  zone: 'exemple.lan',
  reverse: '20.20.10.in-addr.arpa',
  /** Lignes déjà présentes dans les zones et les réservations (décor des tableaux). */
  neighbours: [
    { name: 'poste-compta-05', octet: 40, mac: '02:5e:3a:91:c4:05' },
    { name: 'poste-compta-06', octet: 41, mac: '02:5e:3a:91:c4:06' },
  ],
  nas: { name: 'sw-etage2', ip: '10.20.1.12' },
  rule: { n: 2, name: 'Postes du domaine' },
  /** Autorité de la PKI intégrée qui signe les certificats de postes (profil « machine »). */
  ca: 'Exemple — Autorité des postes',
  /** Réseau dédié du cluster et adresse de service (VRRP). */
  cluster: { net: '10.9.0.0/24', vip: '10.20.0.10' },
  nodes: [
    { name: 'ddi-01', ip: '10.9.0.1', kind: 'data' },
    { name: 'ddi-02', ip: '10.9.0.2', kind: 'data' },
    { name: 'ddi-03', ip: '10.9.0.3', kind: 'witness' },
  ],
  /** Autres réseaux du tableau de bord (occupation, en adresses utilisées sur la taille). */
  subnets: [
    { name: 'Serveurs', cidr: '10.20.10.0/24', used: 61, size: 254 },
    { name: 'Wi‑Fi', cidr: '10.20.40.0/23', used: 188, size: 510 },
  ],
} as const

/** Occupation de 10.20.20.0/26 avant l'allocation : .0 réseau, .1 passerelle, .2–.41 utilisées, .48–.62 plage DHCP dynamique. */
export type Cell = 'n' | 'g' | 'u' | 'v' | 'o' | 'f'
export function cellAt(octet: number, allocated: boolean): Cell {
  if (octet === 0 || octet === 63) return 'n'
  if (octet === 1) return 'g'
  if (octet === SHOWCASE.poste.octet) return allocated ? 'v' : 'f'
  if (octet >= 48) return 'o'
  if (octet <= 41) return octet % 9 === 4 || octet >= 40 ? 'v' : 'u'
  return 'f'
}
/** Adresses occupées (utilisées, réservations, passerelle), comme le compte de la console. */
export function usedCount(allocated: boolean): number {
  let n = 0
  for (let o = 0; o < 64; o++) if (['u', 'v', 'g'].includes(cellAt(o, allocated))) n++
  return n
}

export const CHAPTERS = ['allocate', 'sync', 'connect', 'failover', 'overview'] as const
export type Chapter = typeof CHAPTERS[number]
export type Screen = 'dash' | 'ipam' | 'sync' | 'connect' | 'cluster'

export interface Scene {
  chapter: Chapter
  screen: Screen
  /** 0 grille, 1 première case libre choisie, 2 formulaire d'adresse rempli, 3 enregistrée */
  alloc: 0 | 1 | 2 | 3
  /** 0 rien, 1 trois lignes + zones à déployer, 2 déploiement (point de restauration), 3 appliqué */
  sync: 0 | 1 | 2 | 3
  /** 0 rien, 1 authentification EAP-TLS acceptée, 2 bail actif dans la traçabilité */
  connect: 0 | 1 | 2
  /** 0 ddi-01 principal, 1 ddi-01 injoignable, 2 ddi-02 principal + adresse de service, 3 ddi-01 revenu en secondaire */
  ha: 0 | 1 | 2 | 3
}

/**
 * État servi (SSR, sans JavaScript, mouvement réduit) : la vue d'ensemble une fois tout fait.
 * L'animation part de cette image et y revient : pas de saut à l'hydratation.
 */
export const FINAL: Scene = { chapter: 'overview', screen: 'dash', alloc: 3, sync: 3, connect: 2, ha: 3 }

export interface Cue { at: number, set: Partial<Scene> }
export const CUES: readonly Cue[] = [
  { at: 0, set: { chapter: 'allocate' } },
  { at: 1400, set: { screen: 'ipam', alloc: 0, sync: 0, connect: 0, ha: 0 } },
  { at: 3400, set: { alloc: 1 } },
  { at: 5400, set: { alloc: 2 } },
  { at: 7400, set: { alloc: 3 } },
  { at: 9600, set: { chapter: 'sync', screen: 'sync' } },
  { at: 10400, set: { sync: 1 } },
  { at: 12600, set: { sync: 2 } },
  { at: 14600, set: { sync: 3 } },
  { at: 16800, set: { chapter: 'connect', screen: 'connect' } },
  { at: 17600, set: { connect: 1 } },
  { at: 20000, set: { connect: 2 } },
  { at: 22400, set: { chapter: 'failover', screen: 'cluster' } },
  { at: 24400, set: { ha: 1 } },
  { at: 26800, set: { ha: 2 } },
  { at: 29200, set: { ha: 3 } },
  { at: 31600, set: { chapter: 'overview', screen: 'dash' } },
]
export const DURATION = 35000
export const CUE_TIMES: readonly number[] = CUES.map(c => c.at)

/** Scène à l'image-clé i (repli des images-clés depuis l'état servi). */
export function sceneAt(i: number): Scene {
  const s: Scene = { ...FINAL }
  for (let k = 0; k <= Math.min(i, CUES.length - 1); k++) Object.assign(s, CUES[k]!.set)
  return s
}

/** Début et fin (ms) de chaque chapitre. */
export function chapterSpan(c: Chapter): { start: number, end: number } {
  const idx = CHAPTERS.indexOf(c)
  const start = CUES.find(k => k.set.chapter === c)!.at
  const nextChapter = CHAPTERS[idx + 1]
  const end = nextChapter ? CUES.find(k => k.set.chapter === nextChapter)!.at : DURATION
  return { start, end }
}
