<script setup lang="ts">
// Animation d'ouverture : la console Ipnoria reconstruite en HTML/CSS joue un scénario réel autour d'un même poste
// (allocation → A + PTR + réservation DHCP → 802.1X EAP-TLS et bail → bascule du cluster → vue d'ensemble).
// Le HTML servi est l'image finale ; la lecture part de cette image et y revient (shared/showcase.ts).
// Une seule lecture, pause automatique hors écran et onglet masqué, aucun mouvement si l'animation est réduite.
import { CHAPTERS, CUE_TIMES, DURATION, SHOWCASE as D, cellAt, chapterSpan, sceneAt, usedCount, type Chapter, type Screen } from '#shared/showcase'

const { t } = useI18n()
const { data: release } = await useRelease()

const box = ref<HTMLElement>()
const sb = useStoryboard(box, CUE_TIMES, DURATION)
const s = computed(() => sceneAt(sb.state.value.index))
const current = computed(() => CHAPTERS.indexOf(s.value.chapter))

// ---- Chapitres (onglets ARIA) et progression ----
const tabs = ref<HTMLButtonElement[]>([])
function go(i: number) {
  const span = chapterSpan(CHAPTERS[i]!)
  // mouvement réduit : l'image finale du chapitre ; sinon le chapitre rejoué depuis son début
  sb.seek(sb.reduced.value ? span.end - 1 : span.start)
}
function onKey(e: KeyboardEvent) {
  const last = CHAPTERS.length - 1
  const i = current.value
  const map: Record<string, number> = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }
  if (!(e.key in map)) return
  e.preventDefault()
  go(map[e.key]!)
  nextTick(() => tabs.value[map[e.key]!]?.focus())
}
function bar(c: Chapter) {
  const i = CHAPTERS.indexOf(c)
  const st = sb.state.value
  if (st.ended || i < current.value) return { style: { transform: 'scaleX(1)' }, run: false }
  if (i > current.value) return { style: { transform: 'scaleX(0)' }, run: false }
  const { start, end } = chapterSpan(c)
  const len = end - start
  const done = Math.min(len, Math.max(0, st.position - start))
  if (!st.running) return { style: { transform: `scaleX(${done / len})` }, run: false }
  return { style: { animationDuration: `${len}ms`, animationDelay: `-${done}ms` }, run: true }
}
const control = computed(() => {
  const st = sb.state.value
  if (st.ended) return { label: t('showcase.replay'), icon: 'replay' as const }
  return st.wanted ? { label: t('showcase.pause'), icon: 'pause' as const } : { label: t('showcase.play'), icon: 'play' as const }
})

// ---- Console : navigation et adresse de la page ----
const PATH: Record<Screen, string> = { dash: '', ipam: 'ipam', sync: 'dns', connect: 'radius', cluster: 'cluster' }
const ACTIVE: Record<Screen, string> = { dash: 'dashboard', ipam: 'ipam', sync: 'dns', connect: 'radius', cluster: 'cluster' }
type Icon = 'home' | 'network' | 'globe' | 'server' | 'activity' | 'filter' | 'wifi' | 'key' | 'import' | 'shield' | 'disc' | 'lock'
const NAV: Array<{ group?: string, items: Array<[key: string, icon: Icon]> }> = [
  { items: [['dashboard', 'home']] },
  { group: 'grpDdi', items: [['ipam', 'network'], ['dns', 'globe'], ['dhcp', 'server'], ['trace', 'activity']] },
  { group: 'grpSecurity', items: [['filtering', 'filter'], ['radius', 'wifi'], ['pki', 'key']] },
  { group: 'grpOps', items: [['import', 'import'], ['ad', 'shield'], ['cluster', 'disc'], ['system', 'lock']] },
]
const title = computed(() => t(`showcase.c.${ACTIVE[s.value.screen]}`))

// ---- IPAM ----
const allocated = computed(() => s.value.alloc >= 3)
const cells = computed(() => Array.from({ length: 64 }, (_, o) => ({ o, k: cellAt(o, allocated.value) })))
const used = computed(() => usedCount(allocated.value))
const pct = computed(() => Math.round((used.value / D.network.size) * 100))
const legend = ['u', 'v', 'g', 'o', 'f'] as const

// ---- Cluster : rôles, états et adresse de service selon l'étape ----
interface NodeView { name: string, ip: string, me: boolean, role: 'leader' | 'replica' | 'witness' | 'unknown', state: string, etcd: 'leader' | 'voter' | 'down', dns: 'primary' | 'secondary' | null, vip: boolean }
const nodes = computed<NodeView[]>(() => {
  const ha = s.value.ha
  const n1Down = ha === 1 || ha === 2
  const n2Leads = ha >= 2
  return [
    { name: 'ddi-01', ip: D.nodes[0].ip, me: false, role: n1Down ? 'unknown' : n2Leads ? 'replica' : 'leader', state: n1Down ? '—' : n2Leads ? 'streaming' : 'running', etcd: n1Down ? 'down' : ha === 0 ? 'leader' : 'voter', dns: n1Down ? null : n2Leads ? 'secondary' : 'primary', vip: ha === 0 },
    { name: 'ddi-02', ip: D.nodes[1].ip, me: true, role: n2Leads ? 'leader' : 'replica', state: n2Leads ? 'running' : 'streaming', etcd: ha === 0 ? 'voter' : 'leader', dns: n2Leads ? 'primary' : 'secondary', vip: n2Leads },
    { name: 'ddi-03', ip: D.nodes[2].ip, me: false, role: 'witness', state: '—', etcd: 'voter', dns: null, vip: false },
  ]
})
const quorumDegraded = computed(() => s.value.ha === 1 || s.value.ha === 2)
const kea = computed(() => quorumDegraded.value
  ? { local: 'partner-down', partner: '—', interrupted: true }
  : { local: 'load-balancing', partner: 'load-balancing', interrupted: false })
const roleLabel = (r: NodeView['role']) => t(`showcase.c.${r === 'leader' ? 'leader' : r === 'replica' ? 'replica' : r === 'witness' ? 'witness' : 'unknown'}`)
const roleTone = (r: NodeView['role']) => (r === 'leader' ? 'tone-ok' : r === 'unknown' ? 'tone-alert' : 'tone-muted')

const services = ['console', 'dns', 'dhcp', 'postgresql', 'patroni', 'etcd', 'keepalived', 'firewall', 'time'] as const
const subnets = computed(() => [
  { name: t('showcase.c.netName'), cidr: D.network.cidr, used: used.value, size: D.network.size },
  { name: t('showcase.c.subnets.servers'), cidr: D.subnets[0].cidr, used: D.subnets[0].used, size: D.subnets[0].size },
  { name: t('showcase.c.subnets.wifi'), cidr: D.subnets[1].cidr, used: D.subnets[1].used, size: D.subnets[1].size },
])
const p = D.poste
const on = (cond: boolean) => (cond ? 'is-on' : '')
</script>

<template>
  <div>
    <p class="sr-only">{{ t('showcase.sr') }}</p>

    <div
      id="showcase-panel"
      role="tabpanel"
      :aria-labelledby="`showcase-tab-${s.chapter}`"
      class="overflow-hidden rounded-2xl border border-line-strong bg-surface sc-shadow"
    >
      <p class="sr-only">{{ t(`showcase.chapters.${s.chapter}.text`) }}</p>
      <!-- barre de fenêtre -->
      <div class="flex items-center gap-4 border-b border-line bg-raised/60 px-4 py-2.5" aria-hidden="true">
        <span class="flex gap-1.5">
          <span class="size-2.5 rounded-full bg-tint/15" /><span class="size-2.5 rounded-full bg-tint/15" /><span class="size-2.5 rounded-full bg-tint/15" />
        </span>
        <span class="flex-1 truncate rounded-md bg-bg/70 px-3 py-1 text-center font-mono text-[0.75rem] text-muted">https://{{ D.host }}/{{ PATH[s.screen] }}</span>
      </div>

      <!-- console reconstruite : décor, décrit au lecteur d'écran par le texte ci-dessus -->
      <div ref="box" class="console relative flex h-[31rem] text-[0.75rem] leading-snug md:aspect-[1440/840] md:h-auto md:text-[0.8rem]" aria-hidden="true">
        <!-- barre latérale -->
        <aside class="hidden w-[13.5rem] shrink-0 flex-col border-r border-line bg-bg/40 p-3 md:flex">
          <div class="flex items-center gap-2 px-1">
            <BrandMark class="size-6 shrink-0" />
            <span class="flex flex-col leading-tight">
              <span class="font-mono font-semibold tracking-tight">Ipnoria</span>
              <span v-if="release?.version" class="font-mono text-[0.75rem] text-muted">v{{ release.version }}</span>
            </span>
          </div>
          <div class="mt-3 flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-muted">
            <AppIcon name="search" :size="13" /><span class="flex-1">{{ t('showcase.c.search') }}</span><span class="rounded border border-line px-1 font-mono text-[0.75rem]">⌘K</span>
          </div>
          <nav class="mt-3 flex flex-col gap-0.5">
            <template v-for="(g, gi) in NAV" :key="gi">
              <span v-if="g.group" class="mt-2.5 px-2 pb-0.5 text-[0.75rem] text-muted">{{ t(`showcase.c.${g.group}`) }}</span>
              <span
                v-for="[k, icon] in g.items"
                :key="k"
                class="relative flex items-center gap-2 rounded-md px-2 py-1"
                :class="ACTIVE[s.screen] === k ? 'text-fg' : 'text-muted'"
              >
                <span class="nav-on" :class="on(ACTIVE[s.screen] === k)" />
                <span class="relative" :class="ACTIVE[s.screen] === k ? 'text-accent' : ''"><AppIcon :name="icon" :size="14" /></span>
                <span class="relative truncate">{{ t(`showcase.c.${k}`) }}</span>
              </span>
            </template>
          </nav>
          <div class="mt-auto flex items-center gap-2 border-t border-line px-1 pt-3">
            <span class="flex size-7 items-center justify-center rounded-full bg-raised font-medium">CM</span>
            <span class="flex flex-col leading-tight"><span>admin.exemple</span><span class="text-[0.75rem] text-muted">{{ t('showcase.c.role') }}</span></span>
          </div>
        </aside>

        <!-- page -->
        <div class="flex min-w-0 flex-1 flex-col">
          <div class="flex h-11 shrink-0 items-center justify-between border-b border-line px-4">
            <span class="font-semibold">{{ title }}</span>
            <span class="flex items-center gap-2 text-muted">
              <span class="rounded-md px-1.5 py-0.5">FR</span>
            </span>
          </div>

          <div class="relative flex-1">
            <!-- 1. Tableau de bord -->
            <section class="screen" :class="on(s.screen === 'dash')">
              <p class="alert tone-ok"><span class="dot bg-ok" />{{ t('showcase.c.applyOk') }}</p>
              <div class="mt-3 grid gap-3 md:grid-cols-[1.25fr_1fr]">
                <div class="card">
                  <p class="card-title">{{ t('showcase.c.utilization') }}</p>
                  <ul class="mt-2 flex flex-col gap-2.5">
                    <li v-for="n in subnets" :key="n.cidr">
                      <div class="flex items-baseline justify-between gap-2"><span class="truncate">{{ n.name }} <span class="font-mono text-muted">{{ n.cidr }}</span></span><span class="font-mono text-muted">{{ Math.round(n.used / n.size * 100) }} %</span></div>
                      <span class="gauge mt-1"><span :style="{ transform: `scaleX(${n.used / n.size})` }" /></span>
                    </li>
                  </ul>
                </div>
                <div class="card hidden md:block">
                  <p class="card-title">{{ t('showcase.c.services') }}</p>
                  <ul class="mt-2 grid grid-cols-1 gap-1.5 lg:grid-cols-2">
                    <li v-for="k in services" :key="k" class="flex items-center gap-2"><span class="dot bg-ok" />{{ t(`showcase.c.svc.${k}`) }}</li>
                  </ul>
                </div>
                <div class="card">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="card-title">{{ t('showcase.c.cluster') }}</p>
                    <span class="flex items-center gap-1.5"><span class="dot bg-ok" />{{ t('showcase.c.quorum') }} : {{ t('showcase.c.quorumOk', { n: 3 }) }}</span>
                  </div>
                  <ul class="mt-2 flex flex-col gap-1.5">
                    <li v-for="n in nodes" :key="n.name" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border border-line px-2.5 py-1.5">
                      <span class="font-mono">{{ n.name }}</span> <span class="badge" :class="roleTone(n.role)">{{ roleLabel(n.role) }}</span>
                      <span v-if="n.vip" class="text-muted">{{ t('showcase.c.vipOnNode') }} · <span class="font-mono">{{ D.cluster.vip }}</span></span>
                    </li>
                  </ul>
                </div>
                <div class="card hidden md:block">
                  <p class="card-title">{{ t('showcase.c.radius') }}</p>
                  <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                    <dt class="text-muted">EAP-TLS</dt><dd><span class="badge tone-ok">{{ t('showcase.c.eapOn') }}</span></dd>
                    <dt class="text-muted">{{ t('showcase.c.rules') }}</dt><dd>{{ t('showcase.c.rulesOn', { n: 3 }) }}</dd>
                  </dl>
                </div>
              </div>
            </section>

            <!-- 2. IPAM : grille d'occupation et formulaire d'adresse -->
            <section class="screen with-form" :class="on(s.screen === 'ipam')">
              <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span class="text-[0.95rem] font-semibold">{{ t('showcase.c.netName') }}</span>
                <span class="font-mono text-muted">{{ D.network.cidr }} · VLAN {{ D.network.vlan }}</span>
              </div>
              <div class="card mt-3">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span class="card-title">{{ t('showcase.c.grid') }}</span>
                  <span class="font-mono text-muted">{{ D.network.cidr }}</span>
                  <span class="text-muted">{{ t('showcase.c.compact', { used, n: D.network.size, pct }) }}</span>
                  <span class="gauge w-24"><span :style="{ transform: `scaleX(${used / D.network.size})` }" /></span>
                </div>
                <div class="grid-cells mt-3">
                  <span
                    v-for="c in cells"
                    :key="c.o"
                    class="cell"
                    :class="[`k-${c.k}`, { 'is-target': c.o === p.octet && s.alloc >= 1 }]"
                  ><span v-if="c.o === p.octet && s.alloc >= 1" class="cell-tag">.{{ c.o }}</span></span>
                </div>
                <p class="mt-2 min-h-5 font-mono">
                  <span v-if="s.alloc >= 3">{{ p.ip }} — {{ t('showcase.c.st.v') }} · {{ p.name }} · {{ p.mac }}</span>
                  <span v-else-if="s.alloc >= 1" class="text-accent">{{ p.ip }} — {{ t('showcase.c.st.f') }}</span>
                </p>
                <ul class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                  <li v-for="l in legend" :key="l" class="flex items-center gap-1.5"><span class="cell cell-legend" :class="`k-${l}`" />{{ t(`showcase.c.st.${l}`) }}</li>
                </ul>
              </div>

              <!-- formulaire « Ajouter » (ouvert par un clic sur la case libre) -->
              <div class="form" :class="on(s.alloc === 2)">
                <p class="text-[0.95rem] font-semibold">{{ t('showcase.c.add') }}</p>
                <p class="text-muted">{{ t('showcase.c.formDesc') }}</p>
                <dl class="mt-3 flex flex-col gap-2">
                  <div class="opt"><dt class="field-l">{{ t('showcase.c.network') }} *</dt><dd class="field-v">{{ t('showcase.c.netName') }}</dd></div>
                  <div><dt class="field-l">IP *</dt><dd class="field-v font-mono">{{ p.ip }}</dd></div>
                  <div><dt class="field-l">{{ t('showcase.c.status') }}</dt><dd class="field-v">{{ t('showcase.c.st.v') }}</dd></div>
                  <div><dt class="field-l">{{ t('showcase.c.hostname') }}</dt><dd class="field-v font-mono">{{ p.name }}</dd></div>
                  <div><dt class="field-l">MAC</dt><dd class="field-v font-mono">{{ p.mac }}</dd></div>
                  <div><dt class="field-l">{{ t('showcase.c.dnsSync') }}</dt><dd class="field-v font-mono">{{ D.zone }}</dd></div>
                </dl>
                <div class="mt-3 flex justify-end gap-2">
                  <span class="btn-c">{{ t('showcase.c.cancel') }}</span>
                  <span class="btn-c btn-c-primary is-on">{{ t('showcase.c.save') }}</span>
                </div>
              </div>
            </section>

            <!-- 3. Une transaction, trois changements, puis le déploiement -->
            <section class="screen" :class="on(s.screen === 'sync')">
              <div class="relative min-h-[2.6rem]">
                <p class="alert tone-warn swap" :class="on(s.sync === 1 || s.sync === 2)">
                  <span class="dot bg-warn" /><span class="flex-1">{{ t('showcase.c.dirty', { n: 2 }) }}</span>
                  <span class="btn-c btn-c-primary is-on"><span v-if="s.sync === 2" class="spin" />{{ t('showcase.c.deploy') }}</span>
                </p>
                <p class="alert tone-ok swap" :class="on(s.sync === 3)"><span class="dot bg-ok" />{{ t('showcase.c.applyOk') }}</p>
              </div>
              <div class="mt-3 flex flex-col gap-3">
                <div class="card">
                  <div class="flex items-center justify-between gap-2"><span class="card-title truncate font-mono">{{ D.zone }}</span><span class="badge" :class="s.sync >= 3 ? 'tone-ok' : 'tone-warn'">{{ s.sync >= 3 ? t('showcase.c.applied') : t('showcase.c.pending') }}</span></div>
                  <div class="rows mt-2">
                    <div class="row head"><span>{{ t('showcase.c.name') }}</span><span>{{ t('showcase.c.type') }}</span><span>{{ t('showcase.c.value') }}</span></div>
                    <div v-for="n in D.neighbours" :key="n.name" class="row opt"><span class="font-mono">{{ n.name }}</span><span class="text-accent">A</span><span class="font-mono">{{ D.network.prefix }}{{ n.octet }}</span></div>
                    <div class="row new" :class="on(s.sync >= 1)"><span class="font-mono">{{ p.name }}</span><span class="text-accent">A</span><span class="font-mono">{{ p.ip }}</span></div>
                  </div>
                </div>
                <div class="card">
                  <div class="flex items-center justify-between gap-2"><span class="card-title truncate font-mono">{{ D.reverse }}</span><span class="badge" :class="s.sync >= 3 ? 'tone-ok' : 'tone-warn'">{{ s.sync >= 3 ? t('showcase.c.applied') : t('showcase.c.pending') }}</span></div>
                  <div class="rows rows-ptr mt-2">
                    <div class="row head"><span>{{ t('showcase.c.name') }}</span><span>{{ t('showcase.c.type') }}</span><span>{{ t('showcase.c.value') }}</span></div>
                    <div v-for="n in D.neighbours" :key="n.name" class="row opt"><span class="font-mono">{{ n.octet }}</span><span class="text-accent">PTR</span><span class="truncate font-mono">{{ n.name }}.{{ D.zone }}.</span></div>
                    <div class="row new" :class="on(s.sync >= 1)"><span class="font-mono">{{ p.octet }}</span><span class="text-accent">PTR</span><span class="truncate font-mono">{{ p.fqdn }}.</span></div>
                  </div>
                </div>
                <div class="card">
                  <span class="card-title">{{ t('showcase.c.dhcp') }} · {{ t('showcase.c.reservations') }}</span>
                  <div class="rows rows-dhcp mt-2">
                    <div class="row head"><span>IP</span><span>MAC</span><span class="hidden md:block">{{ t('showcase.c.hostname') }}</span></div>
                    <div v-for="n in D.neighbours" :key="n.name" class="row opt"><span class="font-mono">{{ D.network.prefix }}{{ n.octet }}</span><span class="truncate font-mono">{{ n.mac }}</span><span class="hidden font-mono md:block">{{ n.name }}</span></div>
                    <div class="row new" :class="on(s.sync >= 1)"><span class="font-mono">{{ p.ip }}</span><span class="truncate font-mono">{{ p.mac }}</span><span class="hidden font-mono md:block">{{ p.name }}</span></div>
                  </div>
                </div>
              </div>
              <p class="toast" :class="on(s.sync === 2)"><span class="dot bg-ok" />{{ t('showcase.c.restore') }}</p>
            </section>

            <!-- 4. Le poste rejoint le réseau : journal RADIUS, puis traçabilité du bail -->
            <section class="screen" :class="on(s.screen === 'connect')">
              <div class="card">
                <span class="card-title">{{ t('showcase.c.radius') }} · {{ t('showcase.c.journal') }}</span>
                <div class="rows rows-radius mt-2">
                  <div class="row head"><span class="hidden sm:block">{{ t('showcase.c.time') }}</span><span>{{ t('showcase.c.result') }}</span><span>{{ t('showcase.c.who') }}</span><span class="hidden lg:block">{{ t('showcase.c.nas') }}</span><span class="hidden md:block">{{ t('showcase.c.why') }}</span></div>
                  <div class="row new" :class="on(s.connect >= 1)">
                    <span class="hidden font-mono sm:block">08:12:04</span><span><span class="badge tone-ok">{{ t('showcase.c.accept') }}</span></span>
                    <span class="truncate"><span class="font-mono">{{ p.fqdn }}</span><span class="text-muted"> · {{ t('showcase.c.computer') }}</span></span>
                    <span class="hidden truncate font-mono lg:block">{{ D.nas.name }} ({{ D.nas.ip }})</span>
                    <span class="hidden truncate md:block">regle {{ D.rule.n }} : {{ D.rule.name }}</span>
                  </div>
                  <dl class="detail rise" :class="on(s.connect >= 1)">
                    <div><dt>{{ t('showcase.c.subject') }} :</dt> <dd class="font-mono">CN={{ p.fqdn }}</dd></div>
                    <div><dt>{{ t('showcase.c.issuer') }} :</dt> <dd class="font-mono">CN={{ D.ca }}</dd></div>
                    <div class="max-md:hidden"><dt>MAC :</dt> <dd class="font-mono">{{ p.mac }}</dd></div>
                    <div class="max-md:hidden"><dt>{{ t('showcase.c.profile') }} :</dt> <dd>{{ t('showcase.c.profileMachine') }}</dd></div>
                  </dl>
                  <div v-for="n in D.neighbours" :key="n.name" class="row opt text-muted">
                    <span class="hidden font-mono sm:block">07:5{{ n.octet - 38 }}:18</span><span><span class="badge tone-ok">{{ t('showcase.c.accept') }}</span></span>
                    <span class="truncate font-mono">{{ n.name }}.{{ D.zone }}</span>
                    <span class="hidden truncate font-mono lg:block">{{ D.nas.name }} ({{ D.nas.ip }})</span>
                    <span class="hidden truncate md:block">regle {{ D.rule.n }} : {{ D.rule.name }}</span>
                  </div>
                </div>
              </div>
              <div class="card mt-3 rise" :class="on(s.connect >= 2)">
                <span class="card-title">{{ t('showcase.c.trace') }}</span>
                <div class="rows rows-trace mt-2">
                  <div class="row head"><span>IP</span><span class="hidden sm:block">MAC</span><span>{{ t('showcase.c.hostname') }}</span><span class="hidden lg:block">{{ t('showcase.c.first') }}</span><span>{{ t('showcase.c.state') }}</span><span class="hidden md:block">{{ t('showcase.c.ipamName') }}</span></div>
                  <div class="row new" :class="on(s.connect >= 2)">
                    <span class="font-mono">{{ p.ip }}</span><span class="hidden font-mono sm:block">{{ p.mac }}</span><span class="truncate font-mono">{{ p.name }}</span>
                    <span class="hidden font-mono lg:block">08:12:06</span><span><span class="badge tone-ok">{{ t('showcase.c.active') }}</span></span><span class="hidden truncate font-mono md:block">{{ p.name }}</span>
                  </div>
                </div>
              </div>
            </section>

            <!-- 5. Le cluster : panne du principal, élection, adresse de service, retour -->
            <section class="screen" :class="on(s.screen === 'cluster')">
              <div class="flex flex-wrap gap-3">
                <p class="alert" :class="quorumDegraded ? 'tone-warn' : 'tone-ok'">
                  <span class="dot" :class="quorumDegraded ? 'bg-warn' : 'bg-ok'" />{{ t('showcase.c.quorum') }} :
                  {{ quorumDegraded ? t('showcase.c.quorumLive', { h: 2, v: 3 }) : t('showcase.c.quorumOk', { n: 3 }) }}
                </p>
                <p class="alert tone-muted">
                  {{ t('showcase.c.vip') }} <span class="font-mono">{{ D.cluster.vip }}</span> ·
                  <span v-if="nodes.find(n => n.vip)" class="font-mono">{{ nodes.find(n => n.vip)?.name }}</span><span v-else>{{ t('showcase.c.vipNone') }}</span>
                </p>
              </div>
              <div class="card mt-3">
                <span class="card-title">{{ t('showcase.c.nodes') }}</span>
                <div class="rows rows-nodes mt-2">
                  <div class="row head"><span>{{ t('showcase.c.name') }}</span><span class="hidden md:block">{{ t('showcase.c.address') }}</span><span>{{ t('showcase.c.kind') }}</span><span class="hidden lg:block">{{ t('showcase.c.state') }}</span><span>{{ t('showcase.c.etcd') }}</span><span class="hidden sm:block">DNS</span></div>
                  <div v-for="n in nodes" :key="n.name" class="row items-start">
                    <span>
                      <span class="font-mono">{{ n.name }}</span><span v-if="n.me" class="badge tone-muted ml-1.5">{{ t('showcase.c.me') }}</span>
                      <span class="vip-line" :class="on(n.vip)">{{ t('showcase.c.vipOnNode') }}</span>
                    </span>
                    <span class="hidden font-mono md:block">{{ n.ip }}</span>
                    <span><span class="badge" :class="roleTone(n.role)">{{ roleLabel(n.role) }}</span></span>
                    <span class="hidden font-mono text-muted lg:block">{{ n.state }}</span>
                    <span><span class="badge" :class="n.etcd === 'down' ? 'tone-alert' : 'tone-ok'">{{ t(n.etcd === 'down' ? 'showcase.c.etcdDown' : n.etcd === 'leader' ? 'showcase.c.etcdLeader' : 'showcase.c.etcdVoter') }}</span></span>
                    <span class="hidden sm:block"><span v-if="n.dns" class="badge" :class="n.dns === 'primary' ? 'tone-ok' : 'tone-muted'">{{ t(n.dns === 'primary' ? 'showcase.c.bindPrimary' : 'showcase.c.bindSecondary') }}</span><span v-else class="text-muted">—</span></span>
                  </div>
                </div>
              </div>
              <div class="card mt-3 hidden sm:block">
                <span class="card-title">{{ t('showcase.c.kea') }}</span>
                <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                  <dt class="text-muted">{{ t('showcase.c.haMode') }}</dt><dd class="font-mono">load-balancing</dd>
                  <dt class="text-muted">{{ t('showcase.c.haLocal') }}</dt><dd><span class="badge font-mono" :class="kea.interrupted ? 'tone-warn' : 'tone-ok'">{{ kea.local }}</span></dd>
                  <dt class="text-muted">{{ t('showcase.c.haPartner') }}</dt><dd><span class="badge font-mono" :class="kea.interrupted ? 'tone-warn' : 'tone-ok'">{{ kea.partner }}</span><span v-if="kea.interrupted" class="ml-2 text-muted">{{ t('showcase.c.haInterrupted') }}</span></dd>
                </dl>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>

    <!-- chapitres et lecture -->
    <div class="mt-4 flex flex-col gap-3 md:flex-row md:items-start">
      <div role="tablist" :aria-label="t('showcase.label')" class="flex flex-1 gap-2 overflow-x-auto sm:grid sm:grid-cols-5 sm:overflow-visible" @keydown="onKey">
        <button
          v-for="(c, i) in CHAPTERS"
          :id="`showcase-tab-${c}`"
          :key="c"
          ref="tabs"
          role="tab"
          type="button"
          :aria-selected="i === current"
          aria-controls="showcase-panel"
          :tabindex="i === current ? 0 : -1"
          class="group flex min-h-11 min-w-[6.75rem] shrink-0 flex-col justify-start rounded-lg px-1 pb-2 pt-1 text-left sm:min-w-0"
          @click="go(i)"
        >
          <span class="progress" aria-hidden="true">
            <span
              :key="`${c}-${sb.state.value.index}-${sb.state.value.running}-${sb.stamp.value}`"
              :class="{ run: bar(c).run }"
              :style="bar(c).style"
            />
          </span>
          <span class="mt-2 block truncate text-sm font-medium" :class="i === current ? 'text-fg' : 'text-muted group-hover:text-fg'">{{ t(`showcase.chapters.${c}.title`) }}</span>
          <span class="mt-0.5 hidden text-[0.8rem] leading-snug text-muted lg:block">{{ t(`showcase.chapters.${c}.text`) }}</span>
        </button>
      </div>
      <!-- Avant l'hydratation (ou sans JavaScript) le bouton garde sa place mais reste invisible et inerte : il n'aurait aucun effet -->
      <button v-if="!sb.reduced.value" type="button" class="btn btn-secondary shrink-0 self-start" :class="{ invisible: !sb.ready.value }" :inert="!sb.ready.value" @click="sb.toggle()">
        <svg v-if="control.icon === 'pause'" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
        <svg v-else-if="control.icon === 'play'" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 7 5.5z" /></svg>
        <AppIcon v-else name="refresh" :size="16" />
        {{ control.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Courbe commune du site ; seuls transform et opacity sont animés */
.console { --ease: cubic-bezier(0.2, 0.7, 0.2, 1); }
.sc-shadow { box-shadow: 0 40px 120px -40px color-mix(in srgb, var(--color-accent) 45%, transparent); }

.screen { position: absolute; inset: 0; overflow: hidden; padding: 1rem; opacity: 0; transition: opacity 450ms var(--ease); pointer-events: none; }
.screen.is-on { opacity: 1; }
@media (min-width: 1024px) { .screen.with-form { padding-right: 22rem; } }

.nav-on { position: absolute; inset: 0; border-radius: 0.375rem; background: color-mix(in srgb, var(--color-accent) 12%, transparent); opacity: 0; transition: opacity 300ms var(--ease); }
.nav-on.is-on { opacity: 1; }

.card { border: 1px solid var(--color-line); border-radius: 0.6rem; background: var(--color-surface); padding: 0.75rem 0.9rem; }
.card-title { font-weight: 600; }
.alert { display: flex; align-items: center; gap: 0.6rem; border-radius: 0.6rem; border: 1px solid var(--color-line); padding: 0.5rem 0.75rem; }
.tone-ok { color: var(--color-fg); background: color-mix(in srgb, var(--color-ok) 12%, transparent); border-color: color-mix(in srgb, var(--color-ok) 30%, transparent); }
.tone-warn { color: var(--color-fg); background: color-mix(in srgb, var(--color-warn) 13%, transparent); border-color: color-mix(in srgb, var(--color-warn) 32%, transparent); }
.tone-alert { color: var(--color-fg); background: color-mix(in srgb, var(--color-alert) 14%, transparent); border-color: color-mix(in srgb, var(--color-alert) 34%, transparent); }
.tone-muted { color: var(--color-muted); background: color-mix(in srgb, var(--color-tint) 4%, transparent); border-color: var(--color-line); }
.badge { display: inline-block; border: 1px solid transparent; border-radius: 0.35rem; padding: 0 0.4rem; line-height: 1.45; white-space: nowrap; }
.dot { display: inline-block; width: 0.45rem; height: 0.45rem; border-radius: 999px; flex-shrink: 0; }

.swap { position: absolute; inset: 0 0 auto; opacity: 0; transform: translateY(-4px); transition: opacity 350ms var(--ease), transform 350ms var(--ease); }
.swap.is-on { opacity: 1; transform: none; }

.gauge { position: relative; display: block; height: 0.35rem; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--color-tint) 9%, transparent); }
.gauge > span { position: absolute; inset: 0; background: var(--color-accent); transform-origin: left; transition: transform 700ms var(--ease); }

/* Grille d'occupation : 16 × 4 à l'écran large, 8 × 8 sur téléphone */
.grid-cells { display: grid; grid-template-columns: repeat(8, 1.85rem); gap: 0.3rem; }
@media (min-width: 768px) { .grid-cells { grid-template-columns: repeat(16, 1.3rem); } }
@media (min-width: 1280px) { .grid-cells { grid-template-columns: repeat(16, 1.5rem); } }
.opt, .row.opt { display: none; }
@media (min-width: 768px) { .opt { display: block; } .row.opt { display: grid; } }
.cell { position: relative; display: block; aspect-ratio: 1; border-radius: 0.25rem; border: 1px solid transparent; }
.cell-legend { width: 0.8rem; height: 0.8rem; aspect-ratio: auto; }
.k-u { background: color-mix(in srgb, var(--color-tint) 20%, transparent); }
.k-v { background: color-mix(in srgb, var(--color-accent) 40%, var(--color-surface)); }
.k-g { background: color-mix(in srgb, var(--color-tint) 46%, transparent); }
.k-o { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-tint) 11%, transparent) 0 3px, transparent 3px 6px); border-color: var(--color-line); }
.k-f { border: 1px dashed var(--color-line-strong); }
.k-n { border-color: var(--color-line); }
.is-target { background: var(--color-accent); border-color: transparent; box-shadow: 0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-accent); }
.cell-tag { position: absolute; left: 50%; bottom: calc(100% + 6px); translate: -50% 0; padding: 0.1rem 0.4rem; border-radius: 0.3rem; background: var(--color-fg); color: var(--color-bg); font: 600 0.75rem/1.3 var(--font-mono); white-space: nowrap; }

/* Formulaire « Ajouter » : panneau posé sur la page, comme la fenêtre de la console */
.form {
  position: absolute; top: 0.75rem; right: 0.75rem; bottom: 0.75rem; width: min(20rem, calc(100% - 1.5rem)); overflow: hidden;
  padding: 0.9rem 1rem; border-radius: 0.75rem; border: 1px solid var(--color-line-strong); background: var(--color-surface);
  box-shadow: 0 24px 60px -24px color-mix(in srgb, var(--color-shade) 50%, transparent);
  opacity: 0; transform: translateX(14px); transition: opacity 380ms var(--ease), transform 380ms var(--ease);
}
.form.is-on { opacity: 1; transform: none; }
.field-l { color: var(--color-muted); margin-bottom: 0.15rem; }
.field-v { border: 1px solid var(--color-line-strong); border-radius: 0.4rem; padding: 0.3rem 0.5rem; background: var(--color-bg); min-height: 1.85rem; }
.btn-c { display: inline-flex; align-items: center; gap: 0.4rem; border-radius: 0.4rem; border: 1px solid var(--color-line-strong); padding: 0.3rem 0.7rem; white-space: nowrap; }
.btn-c-primary { border-color: transparent; background: var(--color-accent-strong); color: var(--color-on-accent); opacity: 0.55; transition: opacity 250ms; }
.btn-c-primary.is-on { opacity: 1; }
.spin { width: 0.8rem; height: 0.8rem; border-radius: 999px; border: 2px solid color-mix(in srgb, var(--color-on-accent) 35%, transparent); border-top-color: var(--color-on-accent); animation: spin 900ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Tableaux en grille (lignes animables) */
.rows { display: flex; flex-direction: column; }
.row { position: relative; display: grid; grid-template-columns: 1.3fr 0.4fr 1fr; gap: 0.6rem; padding: 0.3rem 0.4rem; border-top: 1px solid var(--color-line); }
.row > * { position: relative; min-width: 0; }
.row.head { border-top: 0; color: var(--color-muted); padding-top: 0; }
.row { grid-template-columns: minmax(0, 1.3fr) 3rem minmax(0, 1fr); }
.rows-ptr .row { grid-template-columns: 3rem 3rem minmax(0, 1fr); }
.rows-dhcp .row { grid-template-columns: 7.5rem minmax(0, 1fr); }
@media (min-width: 768px) { .rows-dhcp .row { grid-template-columns: 7.5rem 10rem minmax(0, 1fr); } }
.rows-radius .row { grid-template-columns: 5.5rem minmax(0, 1fr); }
@media (min-width: 640px) { .rows-radius .row { grid-template-columns: 4.5rem 5.5rem minmax(0, 1fr); } }
.rows-trace .row { grid-template-columns: 6.5rem minmax(0, 1fr) 4.5rem; }
.rows-nodes .row { grid-template-columns: minmax(0, 1.4fr) 1fr 1fr; }
@media (min-width: 640px) {
  .rows-trace .row { grid-template-columns: 6.5rem 9.5rem minmax(0, 1fr) 4.5rem; }
  .rows-nodes .row { grid-template-columns: minmax(0, 1.4fr) 1fr 1fr 0.9fr; }
}
@media (min-width: 768px) {
  .rows-radius .row { grid-template-columns: 4.5rem 5.5rem minmax(0, 1.5fr) minmax(0, 1fr); }
  .rows-trace .row { grid-template-columns: 6.5rem 9.5rem minmax(0, 1fr) 4.5rem minmax(0, 1fr); }
  .rows-nodes .row { grid-template-columns: minmax(0, 1.4fr) 6rem 1fr 1fr 0.9fr; }
}
@media (min-width: 1024px) {
  .rows-radius .row { grid-template-columns: 4.5rem 5.5rem minmax(0, 1.5fr) 11rem minmax(0, 1fr); }
  .rows-trace .row { grid-template-columns: 6.5rem 9.5rem minmax(0, 1fr) 4.5rem 4.5rem minmax(0, 1fr); }
  .rows-nodes .row { grid-template-columns: minmax(0, 1.4fr) 6rem 1fr 6rem 1fr 0.9fr; }
}
.row.new::before { content: ""; position: absolute; inset: 0; border-radius: 0.35rem; background: var(--color-accent-soft); opacity: 0; transition: opacity 600ms var(--ease); }
.row.new { opacity: 0; transform: translateY(-4px); transition: opacity 450ms var(--ease), transform 450ms var(--ease); }
.row.new.is-on { opacity: 1; transform: none; }
.row.new.is-on::before { opacity: 1; }
.detail { display: flex; flex-wrap: wrap; gap: 0.15rem 1.25rem; margin: 0 0.4rem 0.35rem; padding: 0.4rem 0.6rem; border-radius: 0.35rem; background: color-mix(in srgb, var(--color-tint) 4%, transparent); }
.detail dt { display: inline; color: var(--color-muted); }
.detail dd { display: inline; }
.rise { opacity: 0; transform: translateY(6px); transition: opacity 450ms var(--ease), transform 450ms var(--ease); }
.rise.is-on { opacity: 1; transform: none; }

.vip-line { display: block; color: var(--color-muted); opacity: 0; transition: opacity 400ms var(--ease); white-space: nowrap; }
.vip-line.is-on { opacity: 1; color: var(--color-accent); }

.toast {
  position: absolute; right: 1rem; bottom: 1rem; display: flex; align-items: center; gap: 0.5rem;
  border-radius: 0.6rem; border: 1px solid var(--color-line-strong); background: var(--color-raised); padding: 0.55rem 0.8rem;
  opacity: 0; transform: translateY(8px); transition: opacity 350ms var(--ease), transform 350ms var(--ease);
}
.toast.is-on { opacity: 1; transform: none; }

/* Progression des chapitres : une barre par onglet, avancée par une animation CSS (transform seul, aucune boucle JS) */
.progress { position: relative; display: block; height: 2px; overflow: hidden; border-radius: 999px; background: var(--color-line-strong); }
.progress > span { position: absolute; inset: 0; background: var(--color-accent); transform-origin: left; transform: scaleX(0); }
.progress > span.run { animation-name: grow; animation-timing-function: linear; animation-fill-mode: both; }
@keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
</style>
