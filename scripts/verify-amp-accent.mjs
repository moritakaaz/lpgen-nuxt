/**
 * Verify the AMP accent color choices: the shared AMP fallback must use
 * the page's amp_accent manifest field (gold, blue, yellow, purple) with
 * the gradient end darkened to match, the "Game Populer Pilihan" section
 * header gradient and all red glows/borders derived from the same accent,
 * and the page BASE backgrounds (main, card, soft, hero, footer, header,
 * nav) very dark tints of the same accent — not the old dark red-blacks.
 * It must fall back to the red default (#ff174b) when no accent is set.
 * No hardcoded red accent or base value (#570017, #1c070d, #a00025,
 * #ff5577, #82001d, #85001f, #080607, #110a0d, #190c11, #270811,
 * #11080b, #29161d, #10090c, #040303, rgba(255,23,75,...),
 * rgba(8,6,7,...), rgba(12,7,9,...)) may survive in built output
 * except the default red accent itself.
 *
 * Usage: node scripts/verify-amp-accent.mjs
 */
import { readFileSync } from 'node:fs'
import { buildSharedAmp, darkenHex, hexToRgb, lightenHex, findUnresolvedManifestTokens } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const aurumManifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const garnetManifest = JSON.parse(readFileSync(`${root}themes/garnet/manifest.json`, 'utf8'))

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
for (const [theme, manifest] of [['vesper', vesperManifest], ['aurum', aurumManifest], ['garnet', garnetManifest]]) {
  const field = manifest.fields.find(f => f.key === 'amp_accent')
  const names = (field?.options ?? []).map(o => o.label).join(',')
  check(`${theme} manifest declares amp_accent (7 options, default #ff174b)`,
    field?.type === 'select' && field?.token === '{{amp_accent}}'
    && field?.default === '#ff174b' && (field?.options ?? []).length === 7
    && names === 'Merah,Biru Metalic,Ungu Metalic,Emas Metalic,Hijau Zamrud,Perak,Kuning Metalic',
    names || 'field missing')
}

// --- The color helpers ---
check('darkenHex red default', darkenHex('#ff174b') === '#730a22', darkenHex('#ff174b'))
check('darkenHex gold', darkenHex('#d4af37') === '#5f4f19', darkenHex('#d4af37'))
check('darkenHex red darker stop', darkenHex('#ff174b', 0.28) === '#470615', darkenHex('#ff174b', 0.28))
check('lightenHex red', lightenHex('#ff174b') === '#ff5178', lightenHex('#ff174b'))
check('hexToRgb red', hexToRgb('#ff174b') === '255,23,75', hexToRgb('#ff174b'))
check('hexToRgb gold', hexToRgb('#d4af37') === '212,175,55', hexToRgb('#d4af37'))

check('darkenHex red base', darkenHex('#ff174b', 0.05) === '#0d0104', darkenHex('#ff174b', 0.05))
check('darkenHex gold base', darkenHex('#d4af37', 0.05) === '#0b0903', darkenHex('#d4af37', 0.05))
check('darkenHex blue base', darkenHex('#2f7bff', 0.05) === '#02060d', darkenHex('#2f7bff', 0.05))
check('darkenHex red base glow', darkenHex('#ff174b', 0.16) === '#29040c', darkenHex('#ff174b', 0.16))
check('darkenHex gold base glow', darkenHex('#d4af37', 0.16) === '#221c09', darkenHex('#d4af37', 0.16))
check('hexToRgb red base', hexToRgb(darkenHex('#ff174b', 0.05)) === '13,1,4', hexToRgb(darkenHex('#ff174b', 0.05)))
check('hexToRgb gold base', hexToRgb(darkenHex('#d4af37', 0.05)) === '11,9,3', hexToRgb(darkenHex('#d4af37', 0.05)))

// Old hardcoded base backgrounds (dark red-blacks) must not survive.
const oldBaseValues = ['#080607', '#110a0d', '#190c11', '#270811', '#11080b',
  '#29161d', '#10090c', '#040303', 'rgba(8,6,7', 'rgba(12,7,9']
const noOldBaseValues = html => oldBaseValues.every(v => !html.includes(v))
const noHardcodedReds = html => !html.includes('#570017') && !html.includes('#1c070d')
  && !html.includes('#a00025') && !html.includes('#ff5577')
  && !html.includes('#82001d') && !html.includes('#85001f') && noOldBaseValues(html)
const noAccentTokens = html => !html.includes('{{amp_accent}}') && !html.includes('{{amp_accent_dark}}')
  && !html.includes('{{amp_accent_darker}}') && !html.includes('{{amp_accent_light}}')
  && !html.includes('{{amp_accent_rgb}}') && !html.includes('{{amp_base}}')
  && !html.includes('{{amp_base_card}}') && !html.includes('{{amp_base_soft}}')
  && !html.includes('{{amp_base_glow}}') && !html.includes('{{amp_base_deep}}')
  && !html.includes('{{amp_base_rgb}}') && !html.includes('{{amp_hero_image_url}}')

// --- Default (no accent set): red, old gradient ends gone ---
const vesperDefault = buildSharedAmp(sharedAmp, vesperManifest, defaultState(vesperManifest), settings)
check('default vesper AMP uses #ff174b', vesperDefault.includes('#ff174b'))
check('default vesper AMP gradients to dark red', vesperDefault.includes('linear-gradient(135deg,#ff174b,#730a22)'))
check('default vesper AMP section header gradients dark red',
  vesperDefault.includes('linear-gradient(135deg,#470615,#730a22)'))
check('default vesper AMP register border is lightened red', vesperDefault.includes('#ff5178'))
check('default vesper AMP has no old gradient ends',
  !vesperDefault.includes('#82001d') && !vesperDefault.includes('#85001f'))
check('default vesper AMP has no hardcoded reds beyond the default accent', noHardcodedReds(vesperDefault))
check('default vesper AMP base is dark red #0d0104', vesperDefault.includes('--bg-main: #0d0104'))
check('default vesper AMP card is #140206', vesperDefault.includes('--bg-card: #140206'))
check('default vesper AMP soft is #1f0309', vesperDefault.includes('--bg-soft: #1f0309'))
check('default vesper AMP radial glow is dark red', vesperDefault.includes('radial-gradient(circle at 50% 0%, #29040c 0%, #0d0104 65%)'))
check('default vesper AMP hero-login gradients dark red', vesperDefault.includes('linear-gradient(135deg,#29040c,#140206)'))
check('default vesper AMP footer is #050002', vesperDefault.includes('background: #050002'))
check('default vesper AMP theme-color is #0d0104', vesperDefault.includes('content="#0d0104"'))
check('default vesper AMP header/nav use base rgb', vesperDefault.includes('rgba(13,1,4,.96)') && vesperDefault.includes('rgba(13,1,4,.97)'))
check('default vesper AMP has no old red-black base values', noOldBaseValues(vesperDefault))
check('default vesper AMP has no unresolved amp tokens', noAccentTokens(vesperDefault))
check('default vesper AMP has 0 unresolved manifest tokens',
  findUnresolvedManifestTokens(vesperDefault, vesperManifest).length === 0)

// --- Non-default accents: gold, blue, yellow (vesper), purple (aurum) ---
function checkAccent(theme, manifest, hex, label) {
  const state = { ...defaultState(manifest), amp_accent: hex }
  const html = buildSharedAmp(sharedAmp, manifest, state, settings)
  const dark = darkenHex(hex)
  const darker = darkenHex(hex, 0.28)
  const light = lightenHex(hex)
  const rgb = hexToRgb(hex)
  const base = darkenHex(hex, 0.05)
  const card = darkenHex(hex, 0.08)
  const soft = darkenHex(hex, 0.12)
  const glow = darkenHex(hex, 0.16)
  const deep = darkenHex(hex, 0.02)
  const baseRgb = hexToRgb(base)
  check(`${theme} AMP ${label} uses ${hex}`, html.includes(hex))
  check(`${theme} AMP ${label} gradients to ${dark}`,
    html.includes(`linear-gradient(135deg,${hex},${dark})`))
  check(`${theme} AMP ${label} section header gradients ${darker} to ${dark}`,
    html.includes(`linear-gradient(135deg,${darker},${dark})`))
  check(`${theme} AMP ${label} register border is ${light}`, html.includes(light))
  check(`${theme} AMP ${label} tints use rgb(${rgb})`, html.includes(`rgba(${rgb},`))
  check(`${theme} AMP ${label} base is ${base}`, html.includes(`--bg-main: ${base}`))
  check(`${theme} AMP ${label} card is ${card}`, html.includes(`--bg-card: ${card}`))
  check(`${theme} AMP ${label} soft is ${soft}`, html.includes(`--bg-soft: ${soft}`))
  check(`${theme} AMP ${label} radial glow is ${glow} to ${base}`,
    html.includes(`radial-gradient(circle at 50% 0%, ${glow} 0%, ${base} 65%)`))
  check(`${theme} AMP ${label} hero-login gradients ${glow} to ${card}`,
    html.includes(`linear-gradient(135deg,${glow},${card})`))
  check(`${theme} AMP ${label} footer is ${deep}`, html.includes(`background: ${deep}`))
  check(`${theme} AMP ${label} theme-color is ${base}`, html.includes(`content="${base}"`))
  check(`${theme} AMP ${label} header/nav use base rgb ${baseRgb}`,
    html.includes(`rgba(${baseRgb},.96)`) && html.includes(`rgba(${baseRgb},.97)`))
  check(`${theme} AMP ${label} base is not red-tinted`, noOldBaseValues(html))
  check(`${theme} AMP ${label} has no red accent or old gradient ends`,
    !html.includes('#ff174b') && !html.includes('#82001d') && !html.includes('#85001f')
    && !html.includes('rgba(255,23,75'))
  check(`${theme} AMP ${label} has no hardcoded reds`, noHardcodedReds(html))
  check(`${theme} AMP ${label} has no unresolved amp tokens`, noAccentTokens(html))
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
