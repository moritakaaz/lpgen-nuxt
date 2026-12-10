/**
 * Verify the rebuilt Array flow: one pool per theme.
 *
 * A page created from the Array tab must be a COMPLETE page. Every
 * manifest field gets its theme default, then the Array/pool overrides
 * apply (slug from the phrase, H1 from the pool title, title/meta/
 * description from the next pool variation when the theme has pools).
 * When a theme has no pool files, the field falls back to the theme
 * manifest default and is never left blank. Covers all three themes:
 * Midas has pools (200 lines each), Vesper and Aurum have none yet.
 *
 * Also covers the per-theme pool index (one index across a theme's pools,
 * brand has its own shared index), the wrap to line 1 when a pool is
 * exhausted, multi-theme creation (one phrase, one page per theme), and
 * the removals: no Gambar pool, no pool upload/paste/reset, no
 * "Gunakan pool copy" toggle, no built-in 10.057 keyword button.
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
import { defaultPageState, fieldByKey, mergePageState } from '../app/utils/buildTheme.ts'
import {
  emptyPoolSet,
  emptyThemePoolSet,
  parsePoolText,
  previewArrayPages,
  spinPoolSet,
  themePoolFile,
  themePoolWrapped
} from '../app/utils/copyPool.ts'
import { parseArrayText, slugify } from '../app/utils/importExport.ts'

const root = new URL('..', import.meta.url).pathname
const themes = ['midas', 'vesper', 'aurum']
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
check('pools: Midas title pool has 200 lines', midasPools.title.length === 200, `${midasPools.title.length}`)
check('pools: Midas meta pool has 200 lines', midasPools.meta.length === 200, `${midasPools.meta.length}`)
check('pools: Midas description pool has 200 lines', midasPools.description.length === 200, `${midasPools.description.length}`)
check('pools: shared brand pool loads', brand.length > 0, `${brand.length} brands`)
check('pools: Vesper has no theme pools yet (missing files load empty)',
  loadThemePool('vesper', 'title').length === 0
  && loadThemePool('vesper', 'meta-description').length === 0
  && loadThemePool('vesper', 'deskripsi').length === 0)
check('pools: Aurum has no theme pools yet (missing files load empty)',
  loadThemePool('aurum', 'title').length === 0
  && loadThemePool('aurum', 'meta-description').length === 0
  && loadThemePool('aurum', 'deskripsi').length === 0)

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
check('wrap: 200-line pool is not wrapped at index 199', !themePoolWrapped(midasPools, 199))
check('wrap: 200-line pool is wrapped at index 200', themePoolWrapped(midasPools, 200))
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
const wrappedRows = previewArrayPages(midasPools, phrases, 199, 0, 'Brand Kamu')
check('wrap: preview at index 199 reuses line 1 for the second page',
  wrappedRows.length === 2
  && expandSpintax(midasPools.title[199], phrases[0]).includes(wrappedRows[0].title)
  && expandSpintax(midasPools.title[0], phrases[1]).includes(wrappedRows[1].title),
  `row 2 title=${JSON.stringify(wrappedRows[1]?.title?.slice(0, 40))}`)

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
  ['over-50 warning', 'Membuat banyak halaman']
]) {
  check(`added: ${name} exists in the editor`, indexVue.includes(present), present)
}

const themePools = { midas: midasPools, vesper: emptyThemePools, aurum: emptyThemePools }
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
check('multi-theme: Midas row uses pool copy, Vesper and Aurum rows use defaults',
  multiRows[0].title !== multiPhrase
  && multiRows[1].title === multiPhrase && multiRows[2].title === multiPhrase)

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
