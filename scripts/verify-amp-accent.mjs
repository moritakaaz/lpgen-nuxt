/**
 * Verify the AMP accent color choices: the shared AMP fallback must use
 * the page's amp_accent manifest field (gold, blue, yellow, purple) with
 * the gradient end darkened to match, and must fall back to the red
 * default (#ff174b) when no accent is set. The old hardcoded dark red
 * gradient ends (#82001d, #85001f) must be gone.
 *
 * Usage: node scripts/verify-amp-accent.mjs
 */
import { readFileSync } from 'node:fs'
import { buildSharedAmp, darkenHex, findUnresolvedManifestTokens } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const aurumManifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))

const settings = {
  domainDasar: 'https://brandkamu.id',
  domainTujuan: 'https://tujuan.example',
  slug: 'toto-4d',
  assetBase: 'assets/'
}

function defaultState(manifest) {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  state.brand = 'Brand Kamu'
  return state
}

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// --- The manifest field ---
for (const [theme, manifest] of [['vesper', vesperManifest], ['aurum', aurumManifest]]) {
  const field = manifest.fields.find(f => f.key === 'amp_accent')
  const names = (field?.options ?? []).map(o => o.label).join(',')
  check(`${theme} manifest declares amp_accent (7 options, default #ff174b)`,
    field?.type === 'select' && field?.token === '{{amp_accent}}'
    && field?.default === '#ff174b' && (field?.options ?? []).length === 7
    && names === 'Merah,Biru Metalic,Ungu Metalic,Emas Metalic,Hijau Zamrud,Perak,Kuning Metalic',
    names || 'field missing')
}

// --- The darken helper ---
check('darkenHex red default', darkenHex('#ff174b') === '#730a22', darkenHex('#ff174b'))
check('darkenHex gold', darkenHex('#d4af37') === '#5f4f19', darkenHex('#d4af37'))

// --- Default (no accent set): red, old gradient ends gone ---
const vesperDefault = buildSharedAmp(sharedAmp, vesperManifest, defaultState(vesperManifest), settings)
check('default vesper AMP uses #ff174b', vesperDefault.includes('#ff174b'))
check('default vesper AMP gradients to dark red', vesperDefault.includes('linear-gradient(135deg,#ff174b,#730a22)'))
check('default vesper AMP has no old gradient ends',
  !vesperDefault.includes('#82001d') && !vesperDefault.includes('#85001f'))
check('default vesper AMP has no unresolved amp tokens',
  !vesperDefault.includes('{{amp_accent}}') && !vesperDefault.includes('{{amp_accent_dark}}'))
check('default vesper AMP has 0 unresolved manifest tokens',
  findUnresolvedManifestTokens(vesperDefault, vesperManifest).length === 0)

// --- Non-default accents: gold, blue, yellow (vesper), purple (aurum) ---
function checkAccent(theme, manifest, hex, label) {
  const state = { ...defaultState(manifest), amp_accent: hex }
  const html = buildSharedAmp(sharedAmp, manifest, state, settings)
  const dark = darkenHex(hex)
  check(`${theme} AMP ${label} uses ${hex}`, html.includes(hex))
  check(`${theme} AMP ${label} gradients to ${dark}`,
    html.includes(`linear-gradient(135deg,${hex},${dark})`))
  check(`${theme} AMP ${label} has no red accent or old gradient ends`,
    !html.includes('#ff174b') && !html.includes('#82001d') && !html.includes('#85001f'))
}

checkAccent('vesper', vesperManifest, '#d4af37', 'gold')
checkAccent('vesper', vesperManifest, '#2f7bff', 'blue')
checkAccent('vesper', vesperManifest, '#ffd700', 'yellow')
checkAccent('aurum', aurumManifest, '#a855f7', 'purple')

// --- Empty accent falls back to the red default ---
const emptyState = { ...defaultState(vesperManifest), amp_accent: '' }
const emptyHtml = buildSharedAmp(sharedAmp, vesperManifest, emptyState, settings)
check('empty amp_accent falls back to #ff174b', emptyHtml.includes('#ff174b') && !emptyHtml.includes('{{amp_accent}}'))

// --- Aurum default ---
const aurumDefault = buildSharedAmp(sharedAmp, aurumManifest, defaultState(aurumManifest), settings)
check('default aurum AMP uses #ff174b', aurumDefault.includes('#ff174b'))

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
