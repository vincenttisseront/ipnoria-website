import { createStoryboard, indexAt, type Storyboard, type StoryboardState } from '#shared/storyboard'

/**
 * Déroulé d'une animation à images-clés, branché sur la page : démarre quand la scène devient visible,
 * se suspend hors écran (IntersectionObserver) et onglet masqué (visibilitychange), respecte prefers-reduced-motion
 * (image finale, aucune lecture). Côté serveur et avant le montage : image finale, rien ne tourne.
 */
export function useStoryboard(target: Ref<HTMLElement | undefined>, cues: readonly number[], duration: number) {
  const state = ref<StoryboardState>({ index: indexAt(cues, duration), position: duration, running: false, wanted: false, ended: true })
  const reduced = ref(false)
  /** Faux tant que la page n'est pas hydratée : les commandes de lecture n'ont aucun effet avant. */
  const ready = ref(false)
  /** Instant (horloge de la page) où la position a été lue pour la dernière fois : sert à caler les barres de progression. */
  const stamp = ref(0)
  let sb: Storyboard | undefined
  let io: IntersectionObserver | undefined
  let started = false

  const onVisibility = () => sb?.block('hidden', document.hidden)

  onMounted(() => {
    ready.value = true
    reduced.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    sb = createStoryboard({
      cues, duration,
      clock: { now: () => performance.now(), set: (fn, ms) => window.setTimeout(fn, ms), clear: h => window.clearTimeout(h as number) },
      onChange: (s) => { state.value = s; stamp.value = performance.now() },
    })
    if (reduced.value) return
    document.addEventListener('visibilitychange', onVisibility)
    sb.block('hidden', document.hidden)
    sb.block('offscreen', true)
    io = new IntersectionObserver(([e]) => {
      const visible = !!e?.isIntersecting
      // première apparition : une seule lecture, de l'image servie jusqu'à l'image finale
      if (visible && !started) { started = true; sb!.restart() }
      sb!.block('offscreen', !visible)
    }, { threshold: 0.35 })
    if (target.value) io.observe(target.value)
  })
  onBeforeUnmount(() => {
    sb?.dispose(); io?.disconnect()
    if (import.meta.client) document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    state,
    reduced,
    ready,
    stamp,
    toggle: () => { if (!sb) return; if (state.value.ended) sb.restart(); else if (state.value.wanted) sb.pause(); else sb.play() },
    seek: (ms: number) => { if (!sb) return; started = true; sb.seek(ms); if (!reduced.value && !state.value.wanted && !state.value.ended) sb.play() },
    restart: () => { started = true; sb?.restart() },
    /** Position courante (ms), lue à la demande. */
    position: () => sb?.state().position ?? duration,
  }
}
