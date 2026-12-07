/**
 * Moteur de déroulé d'une animation à images-clés : une position (en ms) sur une durée fixe,
 * un seul minuteur armé jusqu'à la prochaine image-clé, et des freins (pause demandée, scène hors écran,
 * onglet masqué) qui suspendent la progression sans la perdre. Sans Vue ni DOM : testable avec une horloge simulée.
 */

export interface Clock {
  now: () => number
  set: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

export interface StoryboardState {
  /** Index de la dernière image-clé atteinte. */
  index: number
  /** Position, en ms, au moment de l'état. */
  position: number
  /** La position avance en ce moment. */
  running: boolean
  /** Le visiteur veut la lecture (bouton lecture/pause). */
  wanted: boolean
  /** La fin est atteinte : l'image finale tient. */
  ended: boolean
}

export interface Storyboard {
  readonly duration: number
  state: () => StoryboardState
  play: () => void
  pause: () => void
  /** Va à une position ; la lecture reprend si elle était voulue. */
  seek: (ms: number) => void
  /** Image finale, sans lecture (mouvement réduit). */
  finish: () => void
  /** Retour au début, lecture voulue. */
  restart: () => void
  /** Frein extérieur (« offscreen », « hidden ») : la position ne bouge plus tant qu'il en reste un. */
  block: (reason: string, on: boolean) => void
  dispose: () => void
}

export interface StoryboardOptions {
  /** Instants des images-clés, en ms, croissants ; le premier vaut 0. */
  cues: readonly number[]
  duration: number
  clock: Clock
  onChange?: (s: StoryboardState) => void
  /** Position de départ (par défaut la fin : l'image servie est l'image finale). */
  start?: number
}

export function indexAt(cues: readonly number[], ms: number): number {
  let i = 0
  for (let k = 0; k < cues.length; k++) if (cues[k]! <= ms) i = k
  return i
}

export function createStoryboard(o: StoryboardOptions): Storyboard {
  const { cues, duration, clock } = o
  if (!cues.length || cues[0] !== 0) throw new Error('la première image-clé doit être à 0 ms')
  for (let k = 1; k < cues.length; k++) if (cues[k]! < cues[k - 1]!) throw new Error('images-clés non triées')

  let base = Math.min(Math.max(o.start ?? duration, 0), duration) // position au dernier recalage
  let since = 0 // instant d'horloge du dernier recalage (quand la position avance)
  let wanted = false
  let running = false
  let handle: unknown
  const blockers = new Set<string>()
  let last = ''

  const position = () => (running ? Math.min(duration, base + (clock.now() - since)) : base)
  const ended = () => position() >= duration
  const snapshot = (): StoryboardState => {
    const p = position()
    return { index: indexAt(cues, p), position: p, running, wanted, ended: p >= duration }
  }
  function emit() {
    const s = snapshot()
    const key = `${s.index}|${s.running}|${s.wanted}|${s.ended}`
    if (key === last) return
    last = key
    o.onChange?.(s)
  }
  function disarm() {
    if (handle !== undefined) clock.clear(handle)
    handle = undefined
  }
  function arm() {
    disarm()
    if (!running) return
    const p = position()
    const next = cues.find(c => c > p) ?? duration
    handle = clock.set(tick, Math.max(0, next - p))
  }
  function tick() {
    handle = undefined
    if (ended()) { base = duration; running = false; wanted = false }
    emit()
    arm()
  }
  /** Recalcule « running » d'après l'intention et les freins, sans perdre la position. */
  function sync() {
    const should = wanted && blockers.size === 0 && base < duration
    if (should === running) return
    if (running) base = position()
    running = should
    since = clock.now()
    arm()
  }

  return {
    duration,
    state: snapshot,
    play() {
      if (base >= duration) base = 0
      wanted = true; sync(); emit()
    },
    pause() {
      if (running) base = position()
      wanted = false; running = false; disarm(); emit()
    },
    seek(ms) {
      base = Math.min(Math.max(ms, 0), duration); since = clock.now()
      if (base >= duration) { running = false; wanted = false }
      arm(); sync(); emit()
    },
    finish() {
      wanted = false; running = false; base = duration; disarm(); emit()
    },
    restart() {
      base = 0; since = clock.now(); wanted = true; running = false; sync(); emit()
    },
    block(reason, on) {
      if (on) blockers.add(reason)
      else blockers.delete(reason)
      sync(); emit()
    },
    dispose() { disarm(); running = false },
  }
}
