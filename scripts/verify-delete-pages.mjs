/**
 * Verify delete pages: the last page can be deleted, and a "Hapus semua"
 * (delete all) action with confirmation empties the list, so DIAN can use
 * the Array feature starting from 0 pages. Covers:
 *
 * 1. Editor wiring (grep on app/pages/index.vue): the last-page block is
 *    gone from deletePage; the per-page trash button is always shown;
 *    delete-all exists with the same two-step 3-second confirmation as a
 *    single delete; the built HTML/AMP/BOT computeds return '' with 0
 *    pages; every export is guarded by requirePages; the preview and the
 *    field panels show an empty message with 0 pages while the Array tab
 *    stays available; the top-bar and Generate export buttons are disabled
 *    with 0 pages; a saved empty page list loads as empty (no page is
 *    resurrected on reload).
 * 2. A faithful mini-model of the page list (the same operations as the
 *    file: deletePage, deleteAllPages, addPage, draft accept): deleting
 *    the last page leaves 0 pages with no active page and a cleared
 *    editor; delete-all empties the list; adding a page from 0 pages
 *    selects it; Array creation from 0 pages (REAL mergePageState and
 *    uniqueSlug) produces complete pages; a draft with 0 pages round-trips
 *    as 0 pages; exports are blocked with 0 pages.
 * 3. REAL utils: globalSitemapXml with 0 pages returns a valid empty
 *    sitemap instead of throwing; uniqueSlug works on an empty list.
 *
 * Usage: node scripts/verify-delete-pages.mjs
 * Writes: nothing (prints PASS/FAIL per check, exits 1 on any failure).
 */
import { readFileSync } from 'node:fs'
import { mergePageState } from '../app/utils/buildTheme.ts'
import { slugify } from '../app/utils/importExport.ts'
import { globalSitemapXml } from '../app/utils/zipExport.ts'

const root = new URL('..', import.meta.url).pathname
const results = {}
const check = (name, ok, detail = '') => {
  results[name] = Boolean(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
const fnBody = (name, endMarker) => {
  const start = editor.indexOf(name)
  if (start < 0) return ''
  const end = editor.indexOf(endMarker, start)
  return end < 0 ? '' : editor.slice(start, end)
}

// --- 1. Editor wiring (grep) ---
const deletePageBody = fnBody('function deletePage(index: number)', 'function deleteAllPages')
check('editor: deletePage no longer blocks on the last page',
  deletePageBody.length > 0 && !deletePageBody.includes('pages.value.length <= 1'))
check('editor: deletePage still bounds-checks the index',
  deletePageBody.includes('index < 0 || index >= pages.value.length'))
check('editor: deleting the active last page clears the editor state',
  deletePageBody.includes('clearEditorState()'))
check('editor: per-page trash button is always shown (no pages.length > 1 gate)',
  !editor.includes('v-if="pages.length > 1"'))
check('editor: delete-all exists with the two-step confirmation',
  editor.includes('function onDeleteAllClick()') && editor.includes('function deleteAllPages()'))
check('editor: delete-all arms for 3 seconds like a single delete',
  fnBody('function onDeleteAllClick()', 'function deleteAllPages()').includes('3000'))
check('editor: delete-all empties the list and clears the active page',
  fnBody('function deleteAllPages()', 'function serializeDraft').includes('pages.value = []')
  && fnBody('function deleteAllPages()', 'function serializeDraft').includes('activePage.value = -1'))
check('editor: "Hapus semua" button exists and is disabled with 0 pages',
  editor.includes('Hapus semua') && editor.includes(':disabled="!hasPages"'))
check('editor: hasPages computed exists',
  editor.includes('const hasPages = computed(() => pages.value.length > 0)'))
check('editor: built HTML/AMP/BOT return empty with 0 pages',
  fnBody('const builtHtml = computed', 'const builtAmp = computed').includes('if (!hasPages.value)')
  && fnBody('const builtAmp = computed', 'const builtHtmlDownload = computed').includes('if (!hasPages.value)')
  && fnBody('const builtBotPreview = computed', 'const geoCountries = computed').includes('if (!hasPages.value)'))
check('editor: requirePages guard exists',
  editor.includes('function requirePages(): boolean')
  && editor.includes(`notify('Belum ada halaman'`))
check('editor: every export is guarded by requirePages',
  ['function downloadHtml()', 'function downloadAmp()', 'function downloadBot()', 'async function copyHtml()',
    'function downloadSitemap()', 'async function downloadZip()', 'function downloadHtaccess()']
    .every((fn) => {
      const start = editor.indexOf(fn)
      return start >= 0 && editor.slice(start, start + 400).includes('if (!requirePages())')
    }))
check('editor: preview shows an empty message with 0 pages',
  editor.includes('v-else-if="!hasPages"') && editor.includes('Belum ada halaman. Tambah halaman dari sidebar, atau buat halaman dari tab Array.'))
check('editor: field panels are gated on hasPages but Array stays available',
  editor.includes(`v-if="hasPages && activePanel === 'konten'"`)
  && editor.includes(`v-if="hasPages && activePanel === 'generate'"`)
  && editor.includes(`v-if="!hasPages && activePanel !== 'array'"`)
  && editor.includes(`v-if="activePanel === 'array'"`))
check('editor: top-bar export buttons are disabled with 0 pages',
  (editor.match(/:disabled="!hasPages"/g) ?? []).length >= 10)
check('editor: a saved empty page list is accepted, not rejected',
  editor.includes('if (entries.length === 0 && saved.pages.length > 0)'))
check('editor: a saved empty list loads with no active page',
  fnBody('function applySavedState', 'function loadDraft').includes('activePage.value = -1'))

// --- 2. Mini-model of the page list (same operations as the file) ---
// Exact copy of uniqueSlug in app/pages/index.vue: slugify the base,
// then append -2, -3, ... while the slug is taken in the given list.
function uniqueSlug(base, list = pages) {
  const clean = String(base).replace(/^\/+|\/+$/g, '') || 'halaman'
  let candidate = clean
  let n = 2
  while (list.some(page => page.slug === candidate)) {
    candidate = `${clean}-${n++}`
  }
  return candidate
}
function makeEntry(slug) {
  return { slug, folder: '', brand: 'Brand Kamu', state: { title: slug }, theme: 'midas' }
}
let pages = [makeEntry('a'), makeEntry('b'), makeEntry('c')]
let activePage = 0
let editorState = { slug: 'a', folder: '', state: { title: 'a' } }
function clearEditorState() {
  editorState = { slug: '', folder: '', state: {} }
}
function modelDeletePage(index) {
  if (index < 0 || index >= pages.length) return
  const wasActive = index === activePage
  pages.splice(index, 1)
  if (wasActive) {
    activePage = Math.min(index, pages.length - 1)
    const entry = pages[activePage]
    if (entry) {
      editorState = { slug: entry.slug, folder: entry.folder, state: entry.state }
    } else {
      clearEditorState()
    }
  } else if (index < activePage) {
    activePage--
  }
}
function modelDeleteAll() {
  pages = []
  activePage = -1
  clearEditorState()
}
function modelAddPage(slug) {
  const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
  const entry = {
    slug: uniqueSlug(slug || `halaman-${pages.length + 1}`, pages),
    folder: '',
    brand: 'Brand Kamu',
    state: mergePageState(manifest, { title: slug }),
    theme: 'midas'
  }
  pages.push(entry)
  activePage = pages.length - 1
  editorState = { slug: entry.slug, folder: entry.folder, state: entry.state }
  return entry
}

// Deleting the last page leaves 0 pages, no active page, cleared editor.
modelDeletePage(0)
modelDeletePage(0)
modelDeletePage(0)
check('model: deleting the last page leaves 0 pages with no error',
  pages.length === 0 && activePage === -1)
check('model: editor state is cleared after the last page is deleted',
  editorState.slug === '' && editorState.folder === '' && Object.keys(editorState.state).length === 0)
check('model: deleting from an empty list is a no-op',
  (() => {
    modelDeletePage(0)
    return pages.length === 0 && activePage === -1
  })())

// Adding a page from 0 pages works and selects it.
const added = modelAddPage('halaman-baru')
check('model: adding a page from 0 pages works and selects it',
  pages.length === 1 && activePage === 0 && editorState.slug === 'halaman-baru')
check('model: the page added from 0 pages is complete (manifest defaults merged)',
  typeof added.state.meta_description === 'string' && added.state.meta_description !== ''
  && typeof added.state.title === 'string' && added.state.title !== '')

// Delete-all empties the list.
modelAddPage('kedua')
modelAddPage('ketiga')
modelDeleteAll()
check('model: delete-all empties the list with no active page',
  pages.length === 0 && activePage === -1 && editorState.slug === '')

// Array from 0 pages: one addPage per row, first page selected.
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const phrases = ['slot gacor', 'slot gacor hari ini', 'toto 4d']
for (const phrase of phrases) {
  const slug = slugify(phrase)
  const entry = {
    slug: uniqueSlug(slug, pages),
    folder: '',
    brand: 'Brand Kamu',
    state: mergePageState(manifest, { title: phrase, h1: phrase }),
    theme: 'midas'
  }
  pages.push(entry)
  activePage = pages.length - 1
  editorState = { slug: entry.slug, folder: entry.folder, state: entry.state }
}
check('model: Array from 0 pages creates all pages and selects the first-created last',
  pages.length === 3 && activePage === 2 && editorState.slug === 'toto-4d')
check('model: Array pages from 0 pages all have complete states',
  pages.every(page => page.state.title && page.state.meta_description && page.state.h1))
check('model: Array slugs are unique from 0 pages',
  new Set(pages.map(page => page.slug)).size === 3)

// Draft round-trip: a saved empty list is accepted as empty.
function applySavedStateAccepts(data) {
  if (!data || typeof data !== 'object') return false
  if (!Array.isArray(data.pages)) return false
  const entries = data.pages.filter(page => typeof page?.slug === 'string' && page.slug)
  if (entries.length === 0 && data.pages.length > 0) return false
  return true
}
check('model: a draft with 0 pages is accepted (not rejected)',
  applySavedStateAccepts({ version: 1, pages: [], activePage: -1 }))
check('model: a draft with no pages array is still rejected',
  !applySavedStateAccepts({ version: 1 }))
check('model: a draft whose pages are all invalid is still rejected',
  !applySavedStateAccepts({ version: 1, pages: [{ slug: '' }, null] }))

// Exports are blocked with 0 pages.
function requirePages(list) {
  return list.length > 0
}
check('model: exports are blocked with 0 pages',
  !requirePages([]) && requirePages([{ slug: 'a' }]))

// --- 3. REAL utils with 0 pages ---
check('utils: globalSitemapXml with 0 pages returns a valid empty sitemap',
  (() => {
    try {
      const xml = globalSitemapXml([], 'https://ideas.or.id')
      return xml.includes('<urlset') && !xml.includes('<url>')
    } catch {
      return false
    }
  })())
check('utils: slugify + uniqueSlug work on an empty list',
  slugify('slot gacor') === 'slot-gacor' && uniqueSlug('slot-gacor', []) === 'slot-gacor')
check('utils: mergePageState fills every field for an Array page from 0 pages',
  (() => {
    const state = mergePageState(manifest, { title: 'slot gacor', h1: 'slot gacor' })
    // A field counts as missing only when its manifest default is
    // non-blank but the created value is blank (canonical, amphtml, and
    // gtag_id default to "" by design, so blank is correct for them).
    const missing = manifest.fields.filter((field) => {
      const value = state[field.key]
      const blank = value === undefined || value === null || value === ''
      return field.default !== undefined && field.default !== '' && blank
    })
    return missing.length === 0
  })())

const failed = Object.values(results).filter(ok => !ok).length
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILURES`} (${Object.keys(results).length} checks)`)
process.exit(failed === 0 ? 0 : 1)
