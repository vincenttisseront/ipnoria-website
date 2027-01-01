import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Dépendances indirectes corrigées dans le lockfile : aucune copie ne doit repasser sous la version qui corrige la faille.
const minimums = {
  'js-yaml': '4.3.3', // CVE-2026-162278
  'glob': '14.0.9', // CVE-2026-162274, CVE-2026-162277
}
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8')) as { packages: Record<string, { version?: string }> }

describe('versions corrigées du lockfile', () => {
  it.each(Object.entries(minimums))('%s ≥ %s', (name, minimum) => {
    const versions = Object.entries(lock.packages).filter(([path]) => path.endsWith(`node_modules/${name}`)).map(([, p]) => p.version ?? '')
    const outdated = versions.filter(v => v.localeCompare(minimum, 'en', { numeric: true }) < 0)
    expect(outdated).toEqual([])
  })
})
