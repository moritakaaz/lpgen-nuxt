/**
 * Verify the rebuilt Array flow: one pool per theme.
 *
 * A page created from the Array tab must be a COMPLETE page. Every
 * manifest field gets its theme default, then the Array/pool overrides
 * apply (slug from the phrase, H1 from the pool title, title/meta/
 * description from the next pool variation when the theme has pools).
 * When a theme has no pool files, the field falls back to the theme
 * manifest default and is never left blank. Covers all four themes:
 * Midas has pools (220 lines each), Vesper, Aurum, and Garnet have
 * pools too (200 lines each).
 *
 * Also covers the per-theme pool index (one index across a theme's pools,
 * brand has its own shared index), the wrap to line 1 when a pool is
 * exhausted, multi-theme creation (one phrase, one page per theme), the
 * random pool order (shuffled decks, no repeat inside one deck, reshuffle
 * with a warning when the batch is bigger than the pool, mode persisted
 * in the draft), the brand choice (dealt from the pool by default, or one
 * typed brand for the whole batch with a blank field falling back to the
 * pool), and the removals: no Gambar pool, no pool upload/paste/
 * reset, no "Gunakan pool copy" toggle, no built-in 10.057 keyword button.
 *
 * The page state is resolved through the REAL mergePageState (the same
 * function addPage in app/pages/index.vue calls), and the script also
 * asserts addPage actually calls it and honors a passed theme, so a
 * revert of the fix fails here.
 *
 * Usage: node scripts/verify-array.mjs
 * Writes: nothing (prints PASS/FAIL per check, exits 1 on any failure).
 */
import { readFileSync } from 'node:fs'
import { applyBrand, defaultPageState, fieldByKey, mergePageState } from '../app/utils/buildTheme.ts'
import {
  dealLineIndexes,
  emptyPoolSet,
  emptyThemePoolSet,
  parsePoolText,
  previewArrayPages,
  shortestThemePoolLength,
  spinPoolSet,
  themePoolFile,
  themePoolWrapped
} from '../app/utils/copyPool.ts'
import { parseArrayText, slugify } from '../app/utils/importExport.ts'

const root = new URL('..', import.meta.url).pathname
const themes = ['midas', 'vesper', 'aurum', 'garnet']
const phrases = parseArrayText('slot gacor\nslot gacor hari ini')

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = Boolean(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function loadThemePool(theme, key) {
  try {
    return parsePoolText(readFileSync(`${root}public/pools/${theme}/${theme}-${key}.txt`, 'utf8'))
  } catch {
    return []
  }
}

function loadBrandPool() {
  try {
    return parsePoolText(readFileSync(`${root}public/pools/210-brand.txt`, 'utf8'))
  } catch {
    return []
  }
}

const brand = loadBrandPool()
const midasPools = {
  title: loadThemePool('midas', 'title'),
  meta: loadThemePool('midas', 'meta-description'),
  description: loadThemePool('midas', 'deskripsi'),
  brand
}
const emptyThemePools = { ...emptyThemePoolSet(), brand }

function isBlank(value) {
  return value === undefined || value === null || (typeof value === 'string' && value === '')
}

// --- Theme pool files ---
check('pools: theme pool file paths are /pools/<theme>/<theme>-*.txt',
  themePoolFile('midas', 'title') === '/pools/midas/midas-title.txt'
  && themePoolFile('midas', 'meta') === '/pools/midas/midas-meta-description.txt'
  && themePoolFile('midas', 'description') === '/pools/midas/midas-deskripsi.txt'
  && themePoolFile('vesper', 'title') === '/pools/vesper/vesper-title.txt')
check('pools: Midas title pool has 220 lines', midasPools.title.length === 220, `${midasPools.title.length}`)
check('pools: Midas meta pool has 220 lines', midasPools.meta.length === 220, `${midasPools.meta.length}`)
check('pools: Midas description pool has 220 lines', midasPools.description.length === 220, `${midasPools.description.length}`)
check('pools: shared brand pool loads', brand.length > 0, `${brand.length} brands`)
check('pools: Vesper theme pools have 200 lines each',
  loadThemePool('vesper', 'title').length === 200
  && loadThemePool('vesper', 'meta-description').length === 200
  && loadThemePool('vesper', 'deskripsi').length === 200)
check('pools: Aurum theme pools have 200 lines each',
  loadThemePool('aurum', 'title').length === 200
  && loadThemePool('aurum', 'meta-description').length === 200
  && loadThemePool('aurum', 'deskripsi').length === 200)
check('pools: Garnet theme pools have 200 lines each',
  loadThemePool('garnet', 'title').length === 200
  && loadThemePool('garnet', 'meta-description').length === 200
  && loadThemePool('garnet', 'deskripsi').length === 200)

// --- Pool index: theme pools share one index, brand has its own ---
// Spins are random, so the index split is proven with fixed lines (no
// spintax groups): the same theme index must pick the same title line
// whatever the brand index is, and vice versa.
const fixedPools = {
  title: ['T0', 'T1'],
  meta: ['M0', 'M1'],
  description: ['D0', 'D1'],
  brand: ['B0', 'B1', 'B2', 'B3', 'B4', 'B5']
}
const spunA = spinPoolSet(fixedPools, 0, 0)
const spunB = spinPoolSet(fixedPools, 0, 5)
check('index: title/meta/description follow the theme index, brand follows its own',
  spunA.title === 'T0' && spunA.meta === 'M0' && spunA.description === 'D0' && spunA.brand === 'B0'
  && spunB.title === 'T0' && spunB.meta === 'M0' && spunB.description === 'D0' && spunB.brand === 'B5',
  `0/0=${spunA.title}/${spunA.brand} 0/5=${spunB.title}/${spunB.brand}`)
const spunC = spinPoolSet(fixedPools, 1, 0)
check('index: moving the theme index moves title/meta/description, not the brand',
  spunC.title === 'T1' && spunC.meta === 'M1' && spunC.description === 'D1' && spunC.brand === 'B0')
check('index: theme pool wraps instead of failing',
  spinPoolSet(midasPools, 201, 211).title !== '' && spinPoolSet(midasPools, 201, 211).brand !== '')
check('index: empty pools spin to empty strings',
  JSON.stringify(spinPoolSet(emptyPoolSet(), 0, 0))
  === JSON.stringify({ title: '', meta: '', description: '', brand: '' }))
check('wrap: 220-line pool is not wrapped at index 219', !themePoolWrapped(midasPools, 219))
check('wrap: 220-line pool is wrapped at index 220', themePoolWrapped(midasPools, 220))
check('wrap: empty theme pools never wrap', !themePoolWrapped(emptyThemePoolSet(), 0))
// All possible expansions of a spintax line, for wrap checks: spins are
// random, so a spun title is proven by membership, not equality.
function expandSpintax(line, keyword = '') {
  const out = line.split('{keyword}').join(keyword)
  // Only {a|b|c} groups expand. Single-brace placeholders like {brand}
  // stay untouched, like spinWith leaves them.
  const match = out.match(/\{([^{}]*\|[^{}]*)\}/)
  if (!match) {
    return [out]
  }
  return [...new Set(match[1].split('|'))]
    .flatMap(option => expandSpintax(out.replace(match[0], option), keyword))
}
const wrappedRows = previewArrayPages(midasPools, phrases, 219, 0, 'Brand Kamu')
check('wrap: preview at index 219 reuses line 1 for the second page',
  wrappedRows.length === 2
  && expandSpintax(midasPools.title[219], phrases[0]).includes(wrappedRows[0].title)
  && expandSpintax(midasPools.title[0], phrases[1]).includes(wrappedRows[1].title),
  `row 2 title=${JSON.stringify(wrappedRows[1]?.title?.slice(0, 40))}`)

// --- Random mode: shuffled decks, no repeat inside one deck ---
const deal5 = dealLineIndexes(200, 5)
check('random: 5 dealt lines from a 200-line pool are unique and in range',
  deal5.indexes.length === 5
  && new Set(deal5.indexes).size === 5
  && deal5.indexes.every(i => i >= 0 && i < 200)
  && deal5.reshuffled === false,
  `dealt=${deal5.indexes.join(',')}`)
const dealSmall = dealLineIndexes(3, 7)
check('random: a batch bigger than the pool reshuffles',
  dealSmall.indexes.length === 7
  && dealSmall.reshuffled === true
  && new Set(dealSmall.indexes.slice(0, 3)).size === 3
  && dealSmall.indexes.every(i => i >= 0 && i < 3),
  `dealt=${dealSmall.indexes.join(',')}`)
check('random: a batch the size of the pool does not reshuffle',
  dealLineIndexes(5, 5).reshuffled === false)
check('random: an empty pool deals only 0 and never reshuffles',
  JSON.stringify(dealLineIndexes(0, 4)) === JSON.stringify({ indexes: [0, 0, 0, 0], reshuffled: false }))
check('random: shortest theme pool length is the shortest non-empty pool',
  shortestThemePoolLength(midasPools) === 220
  && shortestThemePoolLength(emptyThemePoolSet()) === 0
  && shortestThemePoolLength({ title: ['a', 'b', 'c', 'd', 'e'], meta: [], description: ['x', 'y', 'z'] }) === 3)
check('sequential: preview without options still uses the start index',
  previewArrayPages(fixedPools, ['a', 'b'], 1, 0, 'Brand Kamu').map(row => row.title).join(',') === 'T1,T0')

// Random preview with fixed lines (no spintax): the dealt line is the
// value, so the deck and the set property are proven exactly.
const randomPools = {
  title: Array.from({ length: 10 }, (_, i) => `T${i}`),
  meta: Array.from({ length: 10 }, (_, i) => `M${i}`),
  description: Array.from({ length: 10 }, (_, i) => `D${i}`),
  brand: Array.from({ length: 10 }, (_, i) => `B${i}`)
}
const randomThemeDeal = dealLineIndexes(10, 5)
const randomBrandDeal = dealLineIndexes(10, 5)
const randomRows = previewArrayPages(randomPools, ['p1', 'p2', 'p3', 'p4', 'p5'], 0, 0, 'Brand Kamu', {
  themeIndexes: randomThemeDeal.indexes,
  brandIndexes: randomBrandDeal.indexes
})
check('random: one row per phrase, titles distinct, brands distinct',
  randomRows.length === 5
  && new Set(randomRows.map(row => row.title)).size === 5
  && new Set(randomRows.map(row => row.brand)).size === 5)
check('random: the same dealt line feeds title, meta, and description as one set',
  randomRows.every((row, i) => {
    const line = randomThemeDeal.indexes[i]
    return row.title === `T${line}` && row.meta === `M${line}` && row.description === `D${line}`
  }))

// --- Preview: new signature, no toggle, fallback without pools ---
const midasRows = previewArrayPages(midasPools, phrases, 0, 0, 'Brand Kamu')
check('preview: one row per selected phrase', midasRows.length === phrases.length)
check('preview: Midas rows carry spun pool values',
  midasRows.every(row => row.title !== '' && row.meta !== '' && row.description !== '' && row.brand !== ''))
check('preview: Midas rows get distinct titles', new Set(midasRows.map(row => row.title)).size === phrases.length)
const emptyRows = previewArrayPages(emptyThemePools, phrases, 0, 0, 'Brand Kamu')
check('preview: empty theme pools keep the phrase as the title and the fallback brand',
  emptyRows.every(row => row.title === row.phrase && row.meta === '' && row.description === '')
  && emptyRows.every(row => row.brand !== ''), `brand=${emptyRows[0]?.brand}`)

// Exact copy of the sparse-state construction in createPagesFromArray
// (app/pages/index.vue). `manifest` is the row theme's manifest.
function sparseArrayState(manifest, row) {
  const descField = fieldByKey(manifest, 'description') ?? fieldByKey(manifest, 'deskripsi')
  const h1Field = fieldByKey(manifest, 'h1')
  const state = { title: row.title }
  if (h1Field) {
    state.h1 = row.title
  }
  if (row.meta) {
    state.meta_description = row.meta
  }
  if (row.description && descField) {
    state[descField.key] = row.description
  }
  return state
}

// addPage resolves a passed state through mergePageState (see index.vue).
function createdPageState(manifest, sparse, brand) {
  const state = mergePageState(manifest, sparse)
  state.brand = brand
  return state
}

const indexVue = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check(
  'addPage merges a passed state over the manifest defaults',
  /state: manifest && entry\?\.state \? mergePageState\(manifest, entry\.state\) : freshStateFor\(brand, themeSlug\)/.test(indexVue),
  'addPage must call mergePageState instead of using the sparse state as-is'
)
check(
  'addPage takes the theme from the passed entry',
  /const themeSlug = \(entry\?\.theme && themeBySlug\(entry\.theme\)\) \? entry\.theme : activeThemeSlug\.value/.test(indexVue)
  && /theme: themeSlug/.test(indexVue),
  'Array pages must be created with their own theme'
)
check(
  'buildTheme exports mergePageState',
  typeof mergePageState === 'function'
)

// Removals: the old shared-pool UI and its localStorage layer are gone.
for (const [name, gone] of [
  ['usePool toggle', 'usePool'],
  ['CUSTOM_POOLS_KEY localStorage layer', 'CUSTOM_POOLS_KEY'],
  ['loadBigArray button', 'loadBigArray'],
  ['built-in 10.057 keyword file', 'array-10057.txt'],
  ['per-pool upload handler', 'onPoolFile'],
  ['pool paste handler', 'onPoolPaste'],
  ['pool reset handler', 'resetPoolToDefault'],
  ['custom pool check', 'isPoolCustom'],
  ['pool replace helper', 'replacePool'],
  ['custom pool loader', 'loadCustomPools'],
  ['custom pool saver', 'saveCustomPools'],
  ['old shared pool loader', 'fetchPoolSet'],
  ['Gambar pool row', 'Gambar pool'],
  ['pool copy toggle label', 'Gunakan pool copy']
]) {
  check(`removed: ${name} is gone from the editor`, !indexVue.includes(gone), gone)
}
// Additions: per-theme pools, theme picker, multi-theme creation, wrap warning.
for (const [name, present] of [
  ['Array theme picker state', 'arrayThemeSlug'],
  ['multi-theme checkbox state', 'arrayAllThemes'],
  ['multi-theme checkbox label', 'Satu keyword ke semua tema'],
  ['per-theme pool index', 'poolIndexByTheme'],
  ['shared brand pool index', 'brandPoolIndex'],
  ['per-theme pool loader', 'fetchThemePools'],
  ['shared brand pool loader', 'fetchBrandPool'],
  ['pool wrap check', 'themePoolWrapped'],
  ['wrap warning text', 'habis, mengulang dari baris 1'],
  ['per-theme pool status', 'themePoolStatuses'],
  ['pool status ready text', 'pool siap'],
  ['pool status missing text', 'pool belum ada'],
  ['over-50 warning', 'Membuat banyak halaman'],
  ['pool order state', 'poolOrder'],
  ['Urutan pool label', 'Urutan pool'],
  ['random deck dealer', 'dealLineIndexes'],
  ['shortest theme pool length', 'shortestThemePoolLength']
]) {
  check(`added: ${name} exists in the editor`, indexVue.includes(present), present)
}

const themePools = { midas: midasPools, vesper: emptyThemePools, aurum: emptyThemePools, garnet: emptyThemePools }
for (const theme of themes) {
  const manifest = JSON.parse(readFileSync(`${root}themes/${theme}/manifest.json`, 'utf8'))
  const pools = themePools[theme]
  const rows = previewArrayPages(pools, phrases, 0, 0, 'Brand Kamu')
  for (const row of rows) {
    const slug = slugify(row.phrase)
    const created = createdPageState(manifest, sparseArrayState(manifest, row), row.brand)
    const missing = manifest.fields
      .filter(f => f.default !== undefined && !isBlank(f.default) && isBlank(created[f.key]))
      .map(f => f.key)
    check(
      `${theme} / ${slug}: every defaulted field filled`,
      missing.length === 0,
      missing.length > 0 ? `blank: ${missing.join(', ')}` : `${Object.keys(created).length} keys`
    )
    check(
      `${theme} / ${slug}: H1 follows the title`,
      created.h1 === created.title && !isBlank(created.h1),
      `h1=${JSON.stringify(String(created.h1).slice(0, 40))}`
    )
    check(
      `${theme} / ${slug}: brand is the pool brand`,
      created.brand === row.brand && !isBlank(created.brand),
      `brand=${created.brand}`
    )
    if (theme === 'midas') {
      check(
        `${theme} / ${slug}: meta/description come from the theme pools`,
        created.meta_description === row.meta && created.description === row.description
        && !isBlank(created.meta_description) && !isBlank(created.description),
        'pool values win over the defaults'
      )
    } else {
      const defaults = defaultPageState(manifest)
      check(
        `${theme} / ${slug}: meta/description fall back to the theme default`,
        created.meta_description === defaults.meta_description
        && created.description === defaults.description
        && !isBlank(created.meta_description) && !isBlank(created.description),
        'empty pools must never leave a field blank'
      )
      check(
        `${theme} / ${slug}: title falls back to the phrase`,
        created.title === row.phrase,
        `title=${JSON.stringify(created.title)}`
      )
    }
  }
  // Sitemap-text import passes an empty state; it must also get full defaults.
  const imported = createdPageState(manifest, {}, 'Brand Kamu')
  const missingImport = manifest.fields
    .filter(f => f.default !== undefined && !isBlank(f.default) && isBlank(imported[f.key]))
    .map(f => f.key)
  check(
    `${theme}: sitemap import (empty state) gets full defaults`,
    missingImport.length === 0,
    missingImport.length > 0 ? `blank: ${missingImport.join(', ')}` : 'all defaults present'
  )
  // A normal new page (no overrides) is unchanged by the fix.
  const fresh = defaultPageState(manifest)
  const missingFresh = manifest.fields
    .filter(f => f.default !== undefined && !isBlank(f.default) && isBlank(fresh[f.key]))
    .map(f => f.key)
  check(
    `${theme}: normal new page still gets all defaults`,
    missingFresh.length === 0,
    missingFresh.length > 0 ? `blank: ${missingFresh.join(', ')}` : 'unchanged'
  )
}

// Multi-theme creation: one phrase makes one page per theme, each with its
// own theme pool. The rows are built the same way generateArrayPreview
// builds them (one preview per theme, brand offset running across themes).
const multiPhrase = phrases[0]
let brandOffset = 0
const multiRows = []
for (const theme of themes) {
  const rows = previewArrayPages(themePools[theme], [multiPhrase], 0, brandOffset, 'Brand Kamu')
  for (const row of rows) {
    multiRows.push({ ...row, theme })
  }
  brandOffset += rows.length
}
check('multi-theme: one phrase makes one page per theme', multiRows.length === themes.length)
check('multi-theme: each row carries its theme', multiRows.every((row, i) => row.theme === themes[i]))
for (const row of multiRows) {
  const manifest = JSON.parse(readFileSync(`${root}themes/${row.theme}/manifest.json`, 'utf8'))
  const created = createdPageState(manifest, sparseArrayState(manifest, row), row.brand)
  const missing = manifest.fields
    .filter(f => f.default !== undefined && !isBlank(f.default) && isBlank(created[f.key]))
    .map(f => f.key)
  check(
    `multi-theme / ${row.theme}: page is complete`,
    missing.length === 0,
    missing.length > 0 ? `blank: ${missing.join(', ')}` : `${Object.keys(created).length} keys`
  )
}
check('multi-theme: Midas row uses pool copy, other rows use defaults',
  multiRows[0].title !== multiPhrase
  && multiRows[1].title === multiPhrase && multiRows[2].title === multiPhrase
  && multiRows[3].title === multiPhrase)

// --- Random mode: preview values equal creation values ---
const midasThemeDeal = dealLineIndexes(200, phrases.length)
const midasBrandDeal = dealLineIndexes(brand.length, phrases.length)
const randomMidasRows = previewArrayPages(midasPools, phrases, 0, 0, 'Brand Kamu', {
  themeIndexes: midasThemeDeal.indexes,
  brandIndexes: midasBrandDeal.indexes
})
check('random: preview rows carry spun pool values',
  randomMidasRows.every(row => row.title !== '' && row.meta !== '' && row.description !== '' && row.brand !== ''))
check('random: preview rows get distinct titles',
  new Set(randomMidasRows.map(row => row.title)).size === phrases.length)
const midasManifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
for (const row of randomMidasRows) {
  const created = createdPageState(midasManifest, sparseArrayState(midasManifest, row), row.brand)
  check(
    `random / ${slugify(row.phrase)}: created page uses exactly the previewed values`,
    created.title === row.title && created.meta_description === row.meta
    && created.description === row.description && created.brand === row.brand,
    `title=${JSON.stringify(row.title.slice(0, 30))}`
  )
}

// Random mode in the editor: control, persistence, warning.
check('random: default pool order is sequential',
  /const poolOrder = ref<PoolOrder>\('sequential'\)/.test(indexVue))
check('random: Urutan pool control exists',
  indexVue.includes('Urutan pool') && indexVue.includes('Berurutan') && indexVue.includes('Acak'))
check('random: mode persists in the draft',
  /poolOrder: poolOrder\.value/.test(indexVue)
  && /saved\.poolOrder === 'sequential' \|\| saved\.poolOrder === 'random'/.test(indexVue))
check('random: reshuffle warning text exists',
  indexVue.includes('Acak: halaman lebih banyak dari isi pool'))
check('random: preview regenerates when the mode changes',
  /watch\(\[selectedPhrases, arrayThemeSlug, arrayAllThemes, poolOrder, brandMode\]/.test(indexVue))
check('random: creation skips the sequential index advance in random mode',
  /if \(poolOrder\.value === 'random'\)/.test(indexVue))

// Theme sync: the Array picker always follows the Desain theme. The old
// arrayThemeTouched latch is gone, so the watcher syncs on every active
// theme change, and the draft still saves/restores the Array pick (a
// temporary override until the next theme change).
check('sync: arrayThemeTouched latch is gone', !indexVue.includes('arrayThemeTouched'))
check('sync: watcher always copies the active theme into the Array picker',
  /watch\(activeThemeSlug, \(\) => \{\s*arrayThemeSlug\.value = activeThemeSlug\.value\s*\}\)/.test(indexVue))
check('sync: Array pick sets the batch theme and nothing else',
  /@click="arrayThemeSlug = theme\.manifest\.slug; arrayAllThemes = false"/.test(indexVue)
  && !/@click="[^"]*arrayThemeSlug = theme\.manifest\.slug[^"]*(activeThemeSlug|setActivePageTheme)/.test(indexVue))
check('sync: draft still saves and restores the Array theme',
  /arrayThemeSlug: arrayThemeSlug\.value/.test(indexVue)
  && /if \(typeof saved\.arrayThemeSlug === 'string' && themeBySlug\(saved\.arrayThemeSlug\)\) \{\s*arrayThemeSlug\.value = saved\.arrayThemeSlug\s*\}/.test(indexVue))

// --- Brand choice: dealt from the pool, or one typed brand ---
// Logic first, with the fixed lines above: a typed brand wins on every
// row, the theme pools still deal as usual, and a blank typed brand
// falls back to pool dealing exactly as before.
const customRows = previewArrayPages(fixedPools, ['a', 'b', 'c'], 0, 0, 'Brand Kamu', { customBrand: 'PGSLOT' })
check('brand: a typed brand lands on every row',
  customRows.length === 3 && customRows.every(row => row.brand === 'PGSLOT'),
  `brands=${customRows.map(row => row.brand).join(',')}`)
check('brand: a typed brand leaves the theme pool dealing alone',
  customRows.map(row => row.title).join(',') === 'T0,T1,T0'
  && customRows.map(row => row.meta).join(',') === 'M0,M1,M0')
const customRandomRows = previewArrayPages(randomPools, ['p1', 'p2', 'p3'], 0, 0, 'Brand Kamu', {
  themeIndexes: [3, 1, 4],
  brandIndexes: [2, 5, 9],
  customBrand: 'PGSLOT'
})
check('brand: a typed brand wins over the random brand deck too',
  customRandomRows.every(row => row.brand === 'PGSLOT')
  && customRandomRows.map(row => row.title).join(',') === 'T3,T1,T4')
// One phrase to every theme: the same typed brand on each theme call.
const customMultiRows = themes.flatMap(theme =>
  previewArrayPages(themePools[theme], [multiPhrase], 0, 0, 'Brand Kamu', { customBrand: 'PGSLOT' })
    .map(row => ({ ...row, theme })))
check('brand: a typed brand applies to every theme in the batch',
  customMultiRows.length === themes.length
  && customMultiRows.every(row => row.brand === 'PGSLOT'))
const blankCustomBrands = ['', '   '].map(customBrand =>
  previewArrayPages(fixedPools, ['a', 'b'], 0, 0, 'Brand Kamu', { customBrand })
    .map(row => row.brand).join(','))
check('brand: a blank typed brand falls back to pool dealing',
  blankCustomBrands.every(brands => brands === 'B0,B1'),
  blankCustomBrands.join(' / '))
check('brand: a typed brand is trimmed',
  previewArrayPages(fixedPools, ['a'], 0, 0, 'Brand Kamu', { customBrand: '  PGSLOT  ' })[0].brand === 'PGSLOT')
check('brand: no custom brand option keeps pool dealing unchanged',
  previewArrayPages(fixedPools, ['a', 'b'], 0, 2, 'Brand Kamu')
    .map(row => row.brand).join(',') === 'B2,B3')

// Preview title display: the stored title keeps {brand}, the table shows
// the real brand through applyBrand.
const brandTitlePools = {
  title: ['{brand}: Situs Slot Gacor'],
  meta: ['M0'],
  description: ['D0'],
  brand: ['B0']
}
const brandTitleRow = previewArrayPages(brandTitlePools, ['a'], 0, 0, 'Brand Kamu', { customBrand: 'PGSLOT' })[0]
check('brand: the stored preview title keeps the {brand} placeholder',
  brandTitleRow.title === '{brand}: Situs Slot Gacor' && brandTitleRow.brand === 'PGSLOT')
check('brand: applyBrand fills the placeholder for display',
  applyBrand(brandTitleRow.title, brandTitleRow.brand) === 'PGSLOT: Situs Slot Gacor'
  && applyBrand('{{brand}} Situs', 'PGSLOT') === 'PGSLOT Situs'
  && applyBrand('Tanpa placeholder', 'PGSLOT') === 'Tanpa placeholder')

// Brand choice in the editor: control, datalist, persistence, index gate.
check('brand: default brand mode is the pool',
  /const brandMode = ref<BrandMode>\('pool'\)/.test(indexVue))
check('brand: Brand control exists with both modes',
  indexVue.includes('Dari pool') && indexVue.includes('Brand tertentu'))
check('brand: typed brand input suggests pool names',
  indexVue.includes('list="array-brand-suggestions"')
  && indexVue.includes('<datalist id="array-brand-suggestions">')
  && /v-for="name in brandPool"/.test(indexVue))
check('brand: blank typed brand fallback is explained in the UI',
  indexVue.includes('Kolom kosong, brand diambil dari pool seperti biasa.'))
check('brand: mode and typed brand persist in the draft',
  /brandMode: brandMode\.value/.test(indexVue)
  && /customBrand: customBrand\.value/.test(indexVue)
  && /saved\.brandMode === 'pool' \|\| saved\.brandMode === 'custom'/.test(indexVue)
  && /typeof saved\.customBrand === 'string'/.test(indexVue))
check('brand: preview regenerates when the mode changes',
  /watch\(\[selectedPhrases, arrayThemeSlug, arrayAllThemes, poolOrder, brandMode\]/.test(indexVue))
check('brand: creation does not advance the brand pool index for a typed brand',
  /if \(!activeCustomBrand\.value\) \{\s*brandPoolIndex\.value \+= arrayPreview\.value\.length\s*\}/.test(indexVue))
check('brand: preview table shows the real brand in the title',
  indexVue.includes('{{ applyBrand(row.title, row.brand) }}'))

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
