/**
 * Verify the Array flow: a page created from the Array tab must be a
 * COMPLETE page. Every manifest field gets its theme default, then the
 * Array/pool overrides apply (slug from the phrase, H1 from the pool title,
 * title/meta/description from the next pool variation when pools exist).
 * When a pool file is missing or empty, the field falls back to the theme
 * manifest default and is never left blank. Covers all three themes, in
 * two pool setups: the full pools and DIAN's setup (title/meta/description
 * pools empty, brand/image loaded).
 *
 * The page state is resolved through the REAL mergePageState (the same
 * function addPage in app/pages/index.vue calls), and the script also
 * asserts addPage actually calls it, so a revert of the fix fails here.
 *
 * Usage: node scripts/verify-array.mjs
 * Writes: nothing (prints PASS/FAIL per check, exits 1 on any failure).
 */
import { readFileSync } from 'node:fs'
import { defaultPageState, fieldByKey, mergePageState } from '../app/utils/buildTheme.ts'
import { previewArrayPages, parsePoolText } from '../app/utils/copyPool.ts'
import { parseArrayText, slugify } from '../app/utils/importExport.ts'

const root = new URL('..', import.meta.url).pathname
const themes = ['midas', 'vesper', 'aurum']
const phrases = parseArrayText('slot gacor\nslot gacor hari ini')

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = Boolean(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

function loadPool(name) {
  try {
    return parsePoolText(readFileSync(`${root}public/pools/${name}`, 'utf8'))
  } catch {
    return []
  }
}

const fullPools = {
  title: loadPool('300-title.txt'),
  meta: loadPool('300-meta-description.txt'),
  description: loadPool('300-deskripsi.txt'),
  brand: loadPool('210-brand.txt'),
  image: loadPool('gambar.txt')
}
const dianPools = { ...fullPools, title: [], meta: [], description: [] }

function isBlank(value) {
  return value === undefined || value === null || (typeof value === 'string' && value === '')
}

// Exact copy of the sparse-state construction in createPagesFromArray
// (app/pages/index.vue). `manifest` is the active theme manifest.
function sparseArrayState(manifest, row) {
  const descField = fieldByKey(manifest, 'description') ?? fieldByKey(manifest, 'deskripsi')
  const heroField = fieldByKey(manifest, 'hero_image_url')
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
  if (row.image && heroField) {
    state.hero_image_url = row.image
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
  /state: manifest && entry\?\.state \? mergePageState\(manifest, entry\.state\) : freshStateFor\(brand\)/.test(indexVue),
  'addPage must call mergePageState instead of using the sparse state as-is'
)
check(
  'buildTheme exports mergePageState',
  typeof mergePageState === 'function'
)

for (const theme of themes) {
  const manifest = JSON.parse(readFileSync(`${root}themes/${theme}/manifest.json`, 'utf8'))
  for (const [poolName, pools] of [['full pools', fullPools], ['DIAN\'s pools', dianPools]]) {
    const rows = previewArrayPages(pools, phrases, 0, true, 'Brand Kamu')
    for (const row of rows) {
      const slug = slugify(row.phrase)
      const created = createdPageState(manifest, sparseArrayState(manifest, row), row.brand)
      const missing = manifest.fields
        .filter(f => f.default !== undefined && !isBlank(f.default) && isBlank(created[f.key]))
        .map(f => f.key)
      check(
        `${theme} / ${poolName} / ${slug}: every defaulted field filled`,
        missing.length === 0,
        missing.length > 0 ? `blank: ${missing.join(', ')}` : `${Object.keys(created).length} keys`
      )
      check(
        `${theme} / ${poolName} / ${slug}: H1 follows the title`,
        created.h1 === created.title && !isBlank(created.h1),
        `h1=${JSON.stringify(String(created.h1).slice(0, 40))}`
      )
      check(
        `${theme} / ${poolName} / ${slug}: brand is the pool brand`,
        created.brand === row.brand && !isBlank(created.brand),
        `brand=${created.brand}`
      )
      if (poolName === 'full pools') {
        check(
          `${theme} / ${poolName} / ${slug}: meta/description come from the pools`,
          created.meta_description === row.meta && created.description === row.description
          && !isBlank(created.meta_description) && !isBlank(created.description),
          'pool values win over the defaults'
        )
      } else {
        const defaults = defaultPageState(manifest)
        check(
          `${theme} / ${poolName} / ${slug}: meta/description fall back to the theme default`,
          created.meta_description === defaults.meta_description
          && created.description === defaults.description
          && !isBlank(created.meta_description) && !isBlank(created.description),
          'empty pools must never leave a field blank'
        )
        check(
          `${theme} / ${poolName} / ${slug}: title falls back to the phrase`,
          created.title === row.phrase,
          `title=${JSON.stringify(created.title)}`
        )
      }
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

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
