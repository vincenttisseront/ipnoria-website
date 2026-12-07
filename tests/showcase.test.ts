import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createStoryboard, type Clock } from '#shared/storyboard'
import { CHAPTERS, CUES, CUE_TIMES, DURATION, FINAL, SHOWCASE, cellAt, chapterSpan, sceneAt, usedCount } from '#shared/showcase'

/** Horloge simulée : le temps n'avance que sur demande, les minuteurs se déclenchent dans l'ordre. */
function fakeClock() {
  let now = 0
  let id = 0
  const timers = new Map<number, { at: number, fn: () => void }>()
  const clock: Clock = {
    now: () => now,
    set: (fn, ms) => { timers.set(++id, { at: now + ms, fn }); return id },
    clear: h => { timers.delete(h as number) },
  }
  function advance(ms: number) {
    const end = now + ms
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (!next || next[1].at > end) break
      timers.delete(next[0]); now = next[1].at; next[1].fn()
    }
    now = end
  }
  return { clock, advance, pending: () => timers.size }
}
const board = (c = fakeClock()) => ({ c, sb: createStoryboard({ cues: CUE_TIMES, duration: DURATION, clock: c.clock }) })

describe('déroulé de l\'animation d\'ouverture', () => {
  it('sert l\'image finale tant que rien ne joue (SSR, sans JavaScript)', () => {
    const { sb, c } = board()
    expect(sb.state()).toMatchObject({ ended: true, running: false, position: DURATION })
    expect(sceneAt(sb.state().index)).toEqual(FINAL)
    expect(c.pending()).toBe(0)
  })

  it('mouvement réduit : finish() donne l\'état final complet, sans minuteur armé', () => {
    const { sb, c } = board()
    sb.restart(); c.advance(5000)
    sb.finish()
    expect(sb.state()).toMatchObject({ ended: true, running: false, wanted: false })
    expect(sceneAt(sb.state().index)).toEqual(FINAL)
    expect(FINAL).toMatchObject({ alloc: 3, sync: 3, connect: 2, ha: 3, screen: 'dash' })
    expect(c.pending()).toBe(0)
  })

  it('la lecture part de l\'image servie et y revient : aucune différence au début ni à la fin', () => {
    const first = sceneAt(0)
    expect({ ...first, chapter: FINAL.chapter }).toEqual(FINAL)
    expect(sceneAt(CUES.length - 1)).toEqual(FINAL)
  })

  it('la pause arrête la progression, la reprise repart du même point', () => {
    const { sb, c } = board()
    sb.restart(); c.advance(4000)
    const at = sb.state().position
    sb.pause()
    c.advance(20_000)
    expect(sb.state().position).toBe(at)
    expect(sb.state().running).toBe(false)
    expect(c.pending()).toBe(0)
    sb.play(); c.advance(1000)
    expect(sb.state().position).toBe(at + 1000)
  })

  it('hors écran ou onglet masqué : la position ne bouge plus, puis reprend quand tous les freins sont levés', () => {
    const { sb, c } = board()
    sb.restart(); c.advance(2000)
    sb.block('offscreen', true); sb.block('hidden', true)
    c.advance(10_000)
    expect(sb.state().position).toBe(2000)
    sb.block('offscreen', false); c.advance(5000)
    expect(sb.state().position).toBe(2000)
    sb.block('hidden', false); c.advance(500)
    expect(sb.state().position).toBe(2500)
  })

  it('joue une seule fois puis s\'arrête sur l\'image finale ; « Rejouer » repart du début', () => {
    const { sb, c } = board()
    sb.restart(); c.advance(DURATION * 3)
    expect(sb.state()).toMatchObject({ ended: true, running: false, wanted: false, position: DURATION })
    expect(c.pending()).toBe(0)
    sb.restart(); c.advance(10)
    expect(sb.state()).toMatchObject({ running: true, position: 10, index: 0 })
  })

  it('un chapitre choisi démarre à son début', () => {
    const { sb, c } = board()
    sb.restart(); c.advance(100)
    const { start } = chapterSpan('failover')
    sb.seek(start); c.advance(50)
    expect(sceneAt(sb.state().index).chapter).toBe('failover')
    expect(sb.state().position).toBe(start + 50)
  })

  it('chaque étape laisse au moins deux secondes de lecture', () => {
    // un changement d'écran seul (chapitre, écran) précède de peu ce qu'il montre ; tout le reste tient deux secondes
    const screenOnly = (k: typeof CUES[number]) => Object.keys(k.set).every(f => f === 'chapter' || f === 'screen')
    for (let k = 1; k < CUES.length; k++) {
      const gap = CUES[k]!.at - CUES[k - 1]!.at
      expect(gap, `image ${k}`).toBeGreaterThanOrEqual(screenOnly(CUES[k - 1]!) && k > 1 ? 600 : 1400)
      if (!screenOnly(CUES[k - 1]!)) expect(gap, `image ${k}`).toBeGreaterThanOrEqual(2000)
    }
    expect(DURATION - CUES.at(-1)!.at).toBeGreaterThanOrEqual(2000)
    for (const c of CHAPTERS) {
      const { start, end } = chapterSpan(c)
      expect(end - start, c).toBeGreaterThanOrEqual(3000)
    }
  })
})

describe('données de l\'animation', () => {
  it('une seule adresse change, et le compte d\'occupation suit', () => {
    expect(cellAt(SHOWCASE.poste.octet, false)).toBe('f')
    expect(cellAt(SHOWCASE.poste.octet, true)).toBe('v')
    expect(usedCount(true) - usedCount(false)).toBe(1)
    // .42 est bien la première adresse libre hors passerelle et plage DHCP dynamique
    const firstFree = Array.from({ length: 64 }, (_, o) => o).find(o => cellAt(o, false) === 'f')
    expect(firstFree).toBe(SHOWCASE.poste.octet)
  })

  it('n\'utilise que des adresses privées (RFC 1918), le domaine exemple.lan et des MAC administrées localement', () => {
    const text = JSON.stringify(SHOWCASE)
    for (const ip of text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g) ?? []) expect(ip, ip).toMatch(/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/)
    for (const mac of text.match(/\b[0-9a-f]{2}(?::[0-9a-f]{2}){5}\b/gi) ?? []) expect(Number.parseInt(mac.slice(0, 2), 16) & 2, mac).toBe(2)
    expect(SHOWCASE.poste.fqdn.endsWith('.exemple.lan')).toBe(true)
    expect(SHOWCASE.host).toBe('ddi.exemple.lan')
  })
})

describe('textes de l\'animation', () => {
  const fr = JSON.parse(readFileSync('i18n/locales/fr.json', 'utf8'))
  const en = JSON.parse(readFileSync('i18n/locales/en.json', 'utf8'))
  type Tree = { [k: string]: string | Tree }
  const get = (o: Tree, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Tree)[k] : undefined), o)
  const source = readFileSync('app/components/HeroShowcase.vue', 'utf8')

  it('chaque clé utilisée existe en français et en anglais', () => {
    const keys = new Set<string>()
    for (const m of source.matchAll(/'(showcase\.[a-zA-Z0-9_.]+)'/g)) keys.add(m[1]!)
    for (const g of ['grpDdi', 'grpSecurity', 'grpOps', 'dashboard', 'ipam', 'dns', 'dhcp', 'trace', 'filtering', 'radius', 'pki', 'import', 'ad', 'cluster', 'system']) keys.add(`showcase.c.${g}`)
    for (const st of ['u', 'v', 'g', 'o', 'f']) keys.add(`showcase.c.st.${st}`)
    for (const sv of ['console', 'dns', 'dhcp', 'postgresql', 'patroni', 'etcd', 'keepalived', 'firewall', 'time']) keys.add(`showcase.c.svc.${sv}`)
    for (const c of CHAPTERS) { keys.add(`showcase.chapters.${c}.title`); keys.add(`showcase.chapters.${c}.text`) }
    expect(keys.size).toBeGreaterThan(60)
    for (const k of keys) {
      expect(typeof get(fr, k), `fr : ${k}`).toBe('string')
      expect(typeof get(en, k), `en : ${k}`).toBe('string')
    }
  })

  it('les deux langues ont exactement les mêmes clés', () => {
    const flat = (o: Tree, p = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]))
    expect(flat(fr.showcase).sort()).toEqual(flat(en.showcase).sort())
  })

  it('« Wi‑Fi » porte un trait d\'union insécable', () => {
    for (const l of [fr, en]) {
      const all = JSON.stringify(l.showcase)
      expect(all).not.toMatch(/Wi-Fi/)
      expect(all).toContain('Wi‑Fi')
    }
  })
})
