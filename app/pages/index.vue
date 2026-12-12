<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import { fetchSharedAmp, fetchThemeContent, loadThemes, type LoadedTheme } from '~/utils/themeLoader'
import {
  ampPathFor,
  ampPlacementFor,
  applyBrand,
  assetBaseFor,
  buildSharedAmp,
  buildTheme,
  canonicalUrlFor,
  defaultPageState,
  fieldByKey,
  findUnresolvedManifestTokens,
  mergePageState,
  resolveAmpUrl,
  resolveImageValue,
  resolvePageThemeSlug,
  type BuildSettings,
  type PageState,
  type ThemeField
} from '~/utils/buildTheme'
import {
  extractLocs,
  normalizeFolder,
  parseArrayText,
  slugFromUrl,
  slugify
} from '~/utils/importExport'
import { buildBot } from '~/utils/buildBot'
import {
  dealLineIndexes,
  emptyThemePoolSet,
  fetchBrandPool,
  fetchThemePools,
  previewArrayPages,
  shortestThemePoolLength,
  themePoolWrapped,
  THEME_POOL_KEYS,
  type ArrayPreviewRow,
  type BrandMode,
  type PoolOrder,
  type PoolSet,
  type ThemePoolSet
} from '~/utils/copyPool'
import {
  injectRelatedLinks,
  pickRelatedPages,
  renderRelatedBlock,
  type RelatedPage
} from '~/utils/internalLinks'
import {
  geoActive,
  geoHtaccessLines,
  injectHumanRedirect,
  isAbsoluteHttpUrl,
  parseCountryList,
  type GeoMode
} from '~/utils/geoCloak'
import { buildOutputsZip, buildRobotsTxt, globalSitemapXml, type ZipPage, type ZipThemeContent } from '~/utils/zipExport'

// ---------------------------------------------------------------------------
// Theme loading (generic: every themes/<slug>/ folder with a manifest is a
// theme; no per-theme code anywhere in this file).
// ---------------------------------------------------------------------------
const themes = loadThemes()
const activeThemeSlug = ref(themes[0]?.manifest.slug ?? '')
const activeTheme = computed<LoadedTheme | undefined>(
  () => themes.find(theme => theme.manifest.slug === activeThemeSlug.value) ?? themes[0]
)

// The theme is PER PAGE: each page keeps its own theme slug.
// activeThemeSlug only mirrors the ACTIVE page's theme, so the preview,
// field lists, and downloads always follow the page being edited.
function themeBySlug(slug: string): LoadedTheme | undefined {
  return themes.find(theme => theme.manifest.slug === slug)
}

function themeSlugOf(entry: PageEntry): string {
  return resolvePageThemeSlug(entry.theme, activeThemeSlug.value, themes.map(theme => theme.manifest.slug))
}

function themeName(slug: string): string {
  return themeBySlug(slug)?.manifest.name ?? slug
}

// ---------------------------------------------------------------------------
// Settings (top bar) + page state (from the active manifest's defaults).
// Default preview values: brand "Brand Kamu", domain dasar
// https://brandkamu.id, domain tujuan https://tujuan.example, slug toto-4d.
// ---------------------------------------------------------------------------
// Settings (top bar) + pages. Each page keeps its own full editor state,
// so switching pages preserves edits. Slugs have no leading/trailing
// slashes; the sidebar shows them with slashes.
const DEFAULT_DOMAIN_BASE = 'https://brandkamu.id'
const DEFAULT_DOMAIN_TARGET = 'https://tujuan.example'
const DEFAULT_THEME_SLUG = themes[0]?.manifest.slug ?? ''

const domainBase = ref(DEFAULT_DOMAIN_BASE)
const domainTarget = ref(DEFAULT_DOMAIN_TARGET)

// Geo blocking + cloaking. Off by default; the cloak URL starts at the
// domain tujuan value. These live outside the manifest on purpose:
// geo/cloak are LPGen settings, not per-theme fields.
const geoMode = ref<GeoMode>('off')
const geoCountriesText = ref('')
const cloakOn = ref(false)
const cloakUrl = ref(domainTarget.value)

// Copy pools (spintax) + internal links. One pool per theme, loaded from
// /pools/<theme>/*.txt at runtime; the brand pool is shared. Each theme
// has its own pool index, brand has its own shared index. Internal links
// default off. Pool indexes and the Array theme choice persist in the draft.
const themePools = ref<Record<string, ThemePoolSet>>({})
const brandPool = ref<string[]>([])
const poolsReady = ref(false)
const poolIndexByTheme = ref<Record<string, number>>({})
const brandPoolIndex = ref(0)
const poolNote = ref('')
const internalLinksOn = ref(false)
const internalLinkCount = ref(5)

// The Array tab creates pages for one theme (default: the active page's
// theme) or, when checked, one page per theme for each phrase. The Array
// theme always follows the active theme (Desain card or page switch); a
// manual Array pick is a temporary override for the batch only, until
// the active theme changes next.
const arrayThemeSlug = ref(activeThemeSlug.value)
const arrayAllThemes = ref(false)

// The Array tab draws pool lines in order (default) or shuffled. The
// mode persists in the draft, so a reload never changes it silently.
const poolOrder = ref<PoolOrder>('sequential')
const randomReshuffled = ref(false)

// The Array brand comes from the shared pool (default) or from one typed
// brand for the whole batch. A blank typed brand falls back to the pool,
// so a batch never ends up brand-less. Both persist in the draft.
const brandMode = ref<BrandMode>('pool')
const customBrand = ref('')
const activeCustomBrand = computed(() =>
  brandMode.value === 'custom' ? customBrand.value.trim() : '')

watch(activeThemeSlug, () => {
  arrayThemeSlug.value = activeThemeSlug.value
})

interface PageEntry {
  slug: string
  folder: string
  brand: string
  state: PageState
  theme: string
}

const jsonDrafts = reactive<Record<string, string>>({})
const jsonError = ref('')

function cloneState(state: PageState): PageState {
  return JSON.parse(JSON.stringify(state)) as PageState
}

function syncJsonDrafts() {
  const manifest = activeTheme.value?.manifest
  if (!manifest) {
    return
  }
  for (const field of manifest.fields) {
    if (field.type === 'reviews' || field.type === 'faq') {
      jsonDrafts[field.key] = JSON.stringify(pageState.value[field.key] ?? [], null, 2)
    }
  }
  jsonError.value = ''
}

// Fresh editor state from a theme's manifest defaults. The demo brand is
// "Brand Kamu" even though the manifest's own brand default is BAJAWATOTO.
function freshStateFor(brand: string, themeSlug?: string): PageState {
  const manifest = (themeSlug ? themeBySlug(themeSlug) : undefined)?.manifest
    ?? activeTheme.value?.manifest
  if (!manifest) {
    return {}
  }
  const state = defaultPageState(manifest)
  state.brand = brand
  return state
}

function makeDefaultEntry(slugValue: string): PageEntry {
  return { slug: slugValue, folder: '', brand: 'Brand Kamu', state: freshStateFor('Brand Kamu'), theme: DEFAULT_THEME_SLUG }
}

function defaultPages(): PageEntry[] {
  return [makeDefaultEntry('toto-4d'), makeDefaultEntry('data-macau'), makeDefaultEntry('link-alternatif')]
}

const pages = ref<PageEntry[]>(defaultPages())
const hasPages = computed(() => pages.value.length > 0)
const activePage = ref(0)
const slug = ref(pages.value[0]?.slug ?? 'toto-4d')
const folder = ref(pages.value[0]?.folder ?? '')
const pageState = ref<PageState>(cloneState(pages.value[0]?.state ?? {}))

syncJsonDrafts()

function saveCurrentPage() {
  const entry = pages.value[activePage.value]
  if (!entry) {
    return
  }
  const cleanSlug = slug.value.replace(/^\/+|\/+$/g, '')
  if (cleanSlug) {
    entry.slug = cleanSlug
  }
  entry.folder = normalizeFolder(folder.value)
  entry.theme = activeThemeSlug.value
  const brand = pageState.value.brand
  if (typeof brand === 'string' && brand) {
    entry.brand = brand
  }
  // Only replace the stored state when it changed, so the autosave
  // watcher is not retriggered by its own save.
  const next = cloneState(pageState.value)
  if (JSON.stringify(entry.state) !== JSON.stringify(next)) {
    entry.state = next
  }
}

function loadEntry(entry: PageEntry) {
  slug.value = entry.slug
  folder.value = entry.folder ?? ''
  // Switching pages switches the theme to that page's theme, so the
  // picker, field lists, and preview follow the page being edited.
  activeThemeSlug.value = themeSlugOf(entry)
  pageState.value = cloneState(entry.state)
  syncJsonDrafts()
}

// No page is active (the list is empty): clear the editor fields so the
// preview and the field tabs do not keep showing a deleted page.
function clearEditorState() {
  slug.value = ''
  folder.value = ''
  pageState.value = {}
}

function selectPage(index: number) {
  if (index < 0 || index >= pages.value.length || index === activePage.value) {
    return
  }
  saveCurrentPage()
  activePage.value = index
  const entry = pages.value[index]
  if (entry) {
    loadEntry(entry)
  }
}

// Slugs are unique on their own: the slug alone denotes the page, so
// two pages never share a slug even when their folders differ.
function uniqueSlug(base: string, list: PageEntry[] = pages.value): string {
  const clean = base.replace(/^\/+|\/+$/g, '') || 'halaman'
  let candidate = clean
  let n = 2
  while (list.some(page => page.slug === candidate)) {
    candidate = `${clean}-${n++}`
  }
  return candidate
}

function addPage(entry?: Partial<PageEntry>): number {
  saveCurrentPage()
  const brand = entry?.brand?.trim() || 'Brand Kamu'
  const folderValue = normalizeFolder(entry?.folder ?? '')
  // A new page takes the theme passed in the entry (Array creates pages
  // for a picked theme) or the theme that is active when it is created.
  const themeSlug = (entry?.theme && themeBySlug(entry.theme)) ? entry.theme : activeThemeSlug.value
  const manifest = themeBySlug(themeSlug)?.manifest ?? activeTheme.value?.manifest
  // A passed state is only a partial override (Array, sitemap import), so
  // it is merged over the manifest defaults instead of used as-is; a
  // sparse state must never leave fields blank.
  const newEntry: PageEntry = {
    slug: uniqueSlug(entry?.slug?.trim() || `halaman-${pages.value.length + 1}`, pages.value),
    folder: folderValue,
    brand,
    state: manifest && entry?.state ? mergePageState(manifest, entry.state) : freshStateFor(brand, themeSlug),
    theme: themeSlug
  }
  newEntry.state.brand = brand
  pages.value.push(newEntry)
  const index = pages.value.length - 1
  activePage.value = index
  loadEntry(newEntry)
  scheduleDraftSave()
  return index
}

const confirmDeleteIndex = ref<number | null>(null)

function onDeletePageClick(index: number) {
  if (confirmDeleteIndex.value === index) {
    confirmDeleteIndex.value = null
    deletePage(index)
  } else {
    confirmDeleteIndex.value = index
    setTimeout(() => {
      if (confirmDeleteIndex.value === index) {
        confirmDeleteIndex.value = null
      }
    }, 3000)
  }
}

function deletePage(index: number) {
  if (index < 0 || index >= pages.value.length) {
    return
  }
  confirmDeleteIndex.value = null
  const wasActive = index === activePage.value
  if (!wasActive) {
    saveCurrentPage()
  }
  pages.value.splice(index, 1)
  if (wasActive) {
    activePage.value = Math.min(index, pages.value.length - 1)
    const entry = pages.value[activePage.value]
    if (entry) {
      loadEntry(entry)
    } else {
      // The last page was deleted: no page is active anymore.
      clearEditorState()
    }
  } else if (index < activePage.value) {
    activePage.value--
  }
  scheduleDraftSave()
}

// Delete all pages, same two-step confirmation as a single page delete:
// the first click arms it for 3 seconds, the second click deletes.
const confirmDeleteAll = ref(false)

function onDeleteAllClick() {
  if (confirmDeleteAll.value) {
    confirmDeleteAll.value = false
    deleteAllPages()
  } else {
    confirmDeleteAll.value = true
    setTimeout(() => {
      confirmDeleteAll.value = false
    }, 3000)
  }
}

function deleteAllPages() {
  confirmDeleteIndex.value = null
  confirmDeleteAll.value = false
  pages.value = []
  activePage.value = -1
  clearEditorState()
  scheduleDraftSave()
  notify('Semua halaman dihapus', 'Daftar halaman kosong. Tambah halaman atau buat dari Array.', 'i-lucide-trash-2')
}

// Changing the theme resets ONLY the active page to the new theme's
// defaults; every other page keeps its own theme and content.
function setActivePageTheme(slug: string) {
  const theme = themeBySlug(slug)
  const entry = pages.value[activePage.value]
  if (!theme || !entry || entry.theme === slug) {
    return
  }
  saveCurrentPage()
  entry.theme = slug
  activeThemeSlug.value = slug
  entry.state = freshStateFor(entry.brand, slug)
  loadEntry(entry)
  scheduleDraftSave()
}

// Draft persistence. The editor autosaves to localStorage, debounced;
// before a save overwrites the draft, the previous draft is kept as a
// backup so it can be restored.
// Full outputs/ ZIP export state (actions live with the download helpers).
const mobileAmpOn = ref(false)
const compressImagesOn = ref(true)
const assetFiles = ref<string[]>([])
const zipNote = ref('')
const zipBusy = ref(false)

const DRAFT_KEY = 'lpgen-nuxt-draft-v1'
const BACKUP_KEY = 'lpgen-nuxt-draft-backup-v1'
const hasBackup = ref(false)
const restoreNote = ref('')
let skipNextSave = false
let draftTimer: ReturnType<typeof setTimeout> | undefined

interface DraftData {
  version: number
  domainBase: string
  domainTarget: string
  activeThemeSlug: string
  activePage: number
  pages: PageEntry[]
  geoMode?: GeoMode
  geoCountriesText?: string
  cloakOn?: boolean
  cloakUrl?: string
  mobileAmpOn?: boolean
  compressImagesOn?: boolean
  poolIndexes?: Record<string, number>
  brandPoolIndex?: number
  arrayThemeSlug?: string
  arrayAllThemes?: boolean
  poolOrder?: PoolOrder
  brandMode?: BrandMode
  customBrand?: string
  // Legacy: old drafts kept one shared pool index. Read only, to migrate.
  poolIndex?: number
  internalLinksOn?: boolean
  internalLinkCount?: number
}

function serializeDraft(): DraftData {
  saveCurrentPage()
  return {
    version: 1,
    domainBase: domainBase.value,
    domainTarget: domainTarget.value,
    activeThemeSlug: activeThemeSlug.value,
    activePage: activePage.value,
    geoMode: geoMode.value,
    geoCountriesText: geoCountriesText.value,
    cloakOn: cloakOn.value,
    cloakUrl: cloakUrl.value,
    mobileAmpOn: mobileAmpOn.value,
    compressImagesOn: compressImagesOn.value,
    poolIndexes: { ...poolIndexByTheme.value },
    brandPoolIndex: brandPoolIndex.value,
    arrayThemeSlug: arrayThemeSlug.value,
    arrayAllThemes: arrayAllThemes.value,
    poolOrder: poolOrder.value,
    brandMode: brandMode.value,
    customBrand: customBrand.value,
    internalLinksOn: internalLinksOn.value,
    internalLinkCount: internalLinkCount.value,
    pages: pages.value.map(page => ({ slug: page.slug, folder: page.folder, brand: page.brand, state: cloneState(page.state), theme: page.theme }))
  }
}

function saveDraftNow() {
  if (!import.meta.client) {
    return
  }
  if (skipNextSave) {
    skipNextSave = false
    return
  }
  try {
    const previous = localStorage.getItem(DRAFT_KEY)
    if (previous) {
      localStorage.setItem(BACKUP_KEY, previous)
      hasBackup.value = true
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(serializeDraft()))
  } catch {
    // Storage can be unavailable (private mode, quota); the editor keeps working.
  }
}

function scheduleDraftSave() {
  clearTimeout(draftTimer)
  draftTimer = setTimeout(saveDraftNow, 500)
}

function sanitizeEntry(raw: unknown, fallbackTheme: string): PageEntry | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const entry = raw as Partial<PageEntry>
  const slugValue = typeof entry.slug === 'string' ? entry.slug.replace(/^\/+|\/+$/g, '') : ''
  if (!slugValue) {
    return null
  }
  // Old drafts have no per-page theme: they inherit the draft's global
  // theme (the fallback), so nothing changes theme on load.
  const theme = resolvePageThemeSlug(entry.theme, fallbackTheme, themes.map(theme => theme.manifest.slug))
  const state = entry.state && typeof entry.state === 'object'
    ? cloneState(entry.state as PageState)
    : freshStateFor('Brand Kamu', theme)
  const brand = (typeof state.brand === 'string' && state.brand)
    || (typeof entry.brand === 'string' && entry.brand)
    || 'Brand Kamu'
  state.brand = brand
  return { slug: slugValue, folder: normalizeFolder(entry.folder), brand, state, theme }
}

function applySavedState(data: unknown): boolean {
  if (!data || typeof data !== 'object') {
    return false
  }
  const saved = data as Partial<DraftData>
  if (!Array.isArray(saved.pages)) {
    return false
  }
  const entries: PageEntry[] = []
  const fallbackTheme = typeof saved.activeThemeSlug === 'string' ? saved.activeThemeSlug : ''
  for (const raw of saved.pages) {
    const entry = sanitizeEntry(raw, fallbackTheme)
    if (entry) {
      entry.slug = uniqueSlug(entry.slug, entries)
      entries.push(entry)
    }
  }
  if (entries.length === 0 && saved.pages.length > 0) {
    // Every saved page was invalid; do not trust the rest of the draft.
    return false
  }
  if (typeof saved.domainBase === 'string' && saved.domainBase) {
    domainBase.value = saved.domainBase
  }
  if (typeof saved.domainTarget === 'string' && saved.domainTarget) {
    domainTarget.value = saved.domainTarget
  }
  if (typeof saved.mobileAmpOn === 'boolean') {
    mobileAmpOn.value = saved.mobileAmpOn
  }
  if (typeof saved.compressImagesOn === 'boolean') {
    compressImagesOn.value = saved.compressImagesOn
  }
  if (saved.poolIndexes && typeof saved.poolIndexes === 'object') {
    const next: Record<string, number> = {}
    for (const [themeSlug, index] of Object.entries(saved.poolIndexes)) {
      if (typeof index === 'number' && index >= 0) {
        next[themeSlug] = Math.floor(index)
      }
    }
    poolIndexByTheme.value = next
  } else if (typeof saved.poolIndex === 'number' && saved.poolIndex >= 0) {
    // Old drafts kept one shared index; seed every theme with it.
    const index = Math.floor(saved.poolIndex)
    const next: Record<string, number> = {}
    for (const theme of themes) {
      next[theme.manifest.slug] = index
    }
    poolIndexByTheme.value = next
  }
  if (typeof saved.brandPoolIndex === 'number' && saved.brandPoolIndex >= 0) {
    brandPoolIndex.value = Math.floor(saved.brandPoolIndex)
  }
  if (typeof saved.arrayThemeSlug === 'string' && themeBySlug(saved.arrayThemeSlug)) {
    arrayThemeSlug.value = saved.arrayThemeSlug
  }
  if (typeof saved.arrayAllThemes === 'boolean') {
    arrayAllThemes.value = saved.arrayAllThemes
  }
  if (saved.poolOrder === 'sequential' || saved.poolOrder === 'random') {
    poolOrder.value = saved.poolOrder
  }
  if (saved.brandMode === 'pool' || saved.brandMode === 'custom') {
    brandMode.value = saved.brandMode
  }
  if (typeof saved.customBrand === 'string') {
    customBrand.value = saved.customBrand
  }
  if (typeof saved.internalLinksOn === 'boolean') {
    internalLinksOn.value = saved.internalLinksOn
  }
  if (typeof saved.internalLinkCount === 'number' && saved.internalLinkCount >= 1 && saved.internalLinkCount <= 20) {
    internalLinkCount.value = Math.floor(saved.internalLinkCount)
  }
  if (saved.geoMode === 'off' || saved.geoMode === 'block' || saved.geoMode === 'allow') {
    geoMode.value = saved.geoMode
  }
  if (typeof saved.geoCountriesText === 'string') {
    geoCountriesText.value = saved.geoCountriesText
  }
  if (typeof saved.cloakOn === 'boolean') {
    cloakOn.value = saved.cloakOn
  }
  if (typeof saved.cloakUrl === 'string' && saved.cloakUrl) {
    cloakUrl.value = saved.cloakUrl
  }
  pages.value = entries
  if (entries.length === 0) {
    // A saved empty list stays empty: no page is resurrected on reload.
    activePage.value = -1
    slug.value = ''
    folder.value = ''
    pageState.value = {}
    return true
  }
  activePage.value = Math.min(
    Math.max(typeof saved.activePage === 'number' ? saved.activePage : 0, 0),
    entries.length - 1
  )
  const entry = entries[activePage.value]
  if (entry) {
    // loadEntry switches the editor to the active page's own theme.
    loadEntry(entry)
  }
  return true
}

function loadDraft(): boolean {
  if (!import.meta.client) {
    return false
  }
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    return raw ? applySavedState(JSON.parse(raw) as unknown) : false
  } catch {
    return false
  }
}

function resetDraft() {
  if (import.meta.client) {
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {
      // Storage errors must not block the reset.
    }
  }
  skipNextSave = true
  domainBase.value = DEFAULT_DOMAIN_BASE
  domainTarget.value = DEFAULT_DOMAIN_TARGET
  activeThemeSlug.value = DEFAULT_THEME_SLUG
  geoMode.value = 'off'
  geoCountriesText.value = ''
  cloakOn.value = false
  cloakUrl.value = DEFAULT_DOMAIN_TARGET
  mobileAmpOn.value = false
  compressImagesOn.value = true
  poolIndexByTheme.value = {}
  brandPoolIndex.value = 0
  arrayThemeSlug.value = DEFAULT_THEME_SLUG
  arrayAllThemes.value = false
  poolOrder.value = 'sequential'
  brandMode.value = 'pool'
  customBrand.value = ''
  randomReshuffled.value = false
  internalLinksOn.value = false
  internalLinkCount.value = 5
  pages.value = defaultPages()
  activePage.value = 0
  const entry = pages.value[0]
  if (entry) {
    loadEntry(entry)
  }
  restoreNote.value = ''
}

function resetSettings() {
  domainBase.value = DEFAULT_DOMAIN_BASE
  domainTarget.value = DEFAULT_DOMAIN_TARGET
  // The theme is per page, so resetting the settings leaves every page's
  // theme alone.
  geoMode.value = 'off'
  geoCountriesText.value = ''
  cloakOn.value = false
  cloakUrl.value = DEFAULT_DOMAIN_TARGET
  mobileAmpOn.value = false
  compressImagesOn.value = true
  internalLinksOn.value = false
  internalLinkCount.value = 5
  restoreNote.value = ''
}

function restoreBackup() {
  if (!import.meta.client) {
    return
  }
  let raw: string | null = null
  try {
    raw = localStorage.getItem(BACKUP_KEY)
  } catch {
    raw = null
  }
  if (!raw) {
    restoreNote.value = 'Tidak ada cadangan tersimpan.'
    return
  }
  try {
    restoreNote.value = applySavedState(JSON.parse(raw) as unknown)
      ? 'Cadangan dipulihkan.'
      : 'Cadangan rusak, tidak bisa dipulihkan.'
  } catch {
    restoreNote.value = 'Cadangan rusak, tidak bisa dipulihkan.'
  }
}

watch(
  [domainBase, domainTarget, slug, folder, pageState, activePage, activeThemeSlug, geoMode, geoCountriesText, cloakOn, cloakUrl, mobileAmpOn, compressImagesOn, poolIndexByTheme, brandPoolIndex, arrayThemeSlug, arrayAllThemes, poolOrder, brandMode, customBrand, internalLinksOn, internalLinkCount],
  () => scheduleDraftSave(),
  { deep: true }
)

onMounted(() => {
  if (!import.meta.client) {
    return
  }
  try {
    hasBackup.value = localStorage.getItem(BACKUP_KEY) !== null
  } catch {
    hasBackup.value = false
  }
  loadDraft()
})

// Theme documents are fetched at runtime from /themes/<slug>/ (see
// themeLoader.ts). `themeLoading` is true until the first fetch resolves.
const templateHtml = ref('')
const ampHtml = ref<string | null>(null)
const botHtml = ref<string | null>(null)
const themeLoading = ref(true)
// Shared AMP fallback (themes/shared/amp.html): used when the active theme
// brings no amp.html of its own. Fetched once; the theme's own AMP wins.
const sharedAmpHtml = ref<string | null>(null)
const ampSource = computed<'theme' | 'shared' | 'none'>(() =>
  ampHtml.value ? 'theme' : sharedAmpHtml.value ? 'shared' : 'none')
const ampHtmlResolved = computed(() => ampHtml.value ?? sharedAmpHtml.value)

async function loadThemeContent() {
  const slug = activeTheme.value?.manifest.slug
  if (!slug) {
    return
  }
  themeLoading.value = true
  templateHtml.value = ''
  ampHtml.value = null
  botHtml.value = null
  assetFiles.value = []
  try {
    const content = await fetchThemeContent(slug)
    // Ignore a stale response if the user switched themes mid-fetch.
    if (activeTheme.value?.manifest.slug !== slug) {
      return
    }
    templateHtml.value = content.templateHtml
    ampHtml.value = content.ampHtml
    botHtml.value = content.botHtml
    assetFiles.value = content.assetFiles
  } finally {
    themeLoading.value = false
  }
}

onMounted(async () => {
  loadThemeContent()
  sharedAmpHtml.value = await fetchSharedAmp()
  await loadPools()
})

// The theme documents follow the active page's theme: switching pages
// (or picking a theme card) reloads the template/AMP/BOT documents. The
// theme itself is per page, so this watcher never resets page content.
watch(activeThemeSlug, () => {
  loadThemeContent()
})

// ---------------------------------------------------------------------------
// Copy pools (spintax). One pool per theme, loaded from
// /pools/<theme>/<theme>-*.txt; the brand pool is shared. A theme without
// pool files loads empty pools and falls back to its manifest defaults.
// ---------------------------------------------------------------------------
interface ThemePoolStatus {
  slug: string
  name: string
  title: number
  meta: number
  description: number
  missing: boolean
  wrapped: boolean
}

const themePoolStatuses = computed<ThemePoolStatus[]>(() => themes.map((theme) => {
  const slug = theme.manifest.slug
  const pools = themePools.value[slug] ?? emptyThemePoolSet()
  const missing = THEME_POOL_KEYS.every(key => pools[key].length === 0)
  return {
    slug,
    name: theme.manifest.name ?? slug,
    title: pools.title.length,
    meta: pools.meta.length,
    description: pools.description.length,
    missing,
    wrapped: themePoolWrapped(pools, poolIndexByTheme.value[slug] ?? 0)
  }
}))

function poolSetFor(themeSlug: string): PoolSet {
  const theme = themePools.value[themeSlug] ?? emptyThemePoolSet()
  return { ...theme, brand: brandPool.value }
}

async function loadPools() {
  brandPool.value = await fetchBrandPool()
  const next: Record<string, ThemePoolSet> = {}
  for (const theme of themes) {
    next[theme.manifest.slug] = await fetchThemePools(theme.manifest.slug)
  }
  themePools.value = next
  poolsReady.value = true
  generateArrayPreview()
}

// ---------------------------------------------------------------------------
// Build (generic builder; preview resolves assets to the served public
// path, downloads resolve them to a relative `assets/` folder, or to the
// deployed folder assets when the page has a Folder set).
// ---------------------------------------------------------------------------
const previewAssetBase = computed(
  () => `/themes/${activeTheme.value?.manifest.slug ?? ''}/assets/`
)
const buildSettings = computed<BuildSettings>(() => ({
  domainDasar: domainBase.value,
  domainTujuan: domainTarget.value,
  slug: slug.value,
  assetBase: previewAssetBase.value,
  ampPath: ampPathFor(pageState.value)
}))
// The active page's deployment folder. The preview is untouched (it serves
// assets from the theme public path); downloads point at the deployed
// assets folder, like the ZIP output does.
const downloadFolder = computed(() => normalizeFolder(folder.value))
const downloadSettings = computed<BuildSettings>(() => ({
  ...buildSettings.value,
  assetBase: downloadFolder.value ? assetBaseFor(1, downloadFolder.value) : 'assets/'
}))
// The AMP download climbs out of the AMP URL path, not the page slug, so
// it needs its own settings. Depth is the AMP placement dir segment count.
const downloadAmpDepth = computed(() => {
  const placement = ampPlacementFor(pageState.value, {
    domainDasar: domainBase.value,
    domainTujuan: '',
    slug: slug.value,
    assetBase: '',
    ampPath: ampPathFor(pageState.value)
  })
  return placement.dir.split('/').length
})
const downloadAmpSettings = computed<BuildSettings>(() => ({
  ...buildSettings.value,
  assetBase: downloadFolder.value ? assetBaseFor(downloadAmpDepth.value, downloadFolder.value) : 'assets/'
}))

// Internal links: the block is built from the current page list, so the
// active page contributes its live editor state for its title and AMP URL.
const relatedPages = computed<RelatedPage[]>(() => pages.value.map((page, i) => {
  const state = i === activePage.value ? pageState.value : page.state
  const title = typeof state.title === 'string' && state.title ? state.title : page.slug
  const brand = typeof state.brand === 'string' && state.brand ? state.brand : page.brand
  const ampSettings: BuildSettings = {
    domainDasar: domainBase.value,
    domainTujuan: domainTarget.value,
    slug: page.slug,
    assetBase: previewAssetBase.value,
    ampPath: ampPathFor(state)
  }
  return { slug: page.slug, title, brand, ampUrl: resolveAmpUrl(state, ampSettings) }
}))

function withRelatedLinks(html: string, amp: boolean): string {
  if (!internalLinksOn.value || pages.value.length <= 1) {
    return html
  }
  const targets = pickRelatedPages(relatedPages.value, activePage.value, internalLinkCount.value)
  return injectRelatedLinks(html, renderRelatedBlock(targets, amp))
}

const builtHtml = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  const html = theme && templateHtml.value ? buildTheme(templateHtml.value, theme.manifest, pageState.value, buildSettings.value) : ''
  return withRelatedLinks(html, false)
})
const builtAmp = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  if (!theme || !ampHtmlResolved.value) {
    return ''
  }
  const html = ampSource.value === 'shared'
    ? buildSharedAmp(ampHtmlResolved.value, theme.manifest, pageState.value, buildSettings.value)
    : buildTheme(ampHtmlResolved.value, theme.manifest, pageState.value, buildSettings.value)
  return withRelatedLinks(html, true)
})
const builtHtmlDownload = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  if (!theme || !templateHtml.value) {
    return ''
  }
  const html = buildTheme(templateHtml.value, theme.manifest, pageState.value, downloadSettings.value)
  // Cloaking goes into the DOWNLOADED human HTML only: never the preview
  // (builtHtml), never AMP, never the bot page.
  const cloaked = cloakOn.value ? injectHumanRedirect(html, cloakUrl.value) : html
  return withRelatedLinks(cloaked, false)
})
const builtAmpDownload = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  if (!theme || !ampHtmlResolved.value) {
    return ''
  }
  const html = ampSource.value === 'shared'
    ? buildSharedAmp(ampHtmlResolved.value, theme.manifest, pageState.value, downloadAmpSettings.value)
    : buildTheme(ampHtmlResolved.value, theme.manifest, pageState.value, downloadAmpSettings.value)
  return withRelatedLinks(html, true)
})
const builtBot = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  const html = theme && botHtml.value ? buildBot(botHtml.value, theme.manifest, pageState.value, downloadSettings.value) : ''
  return withRelatedLinks(html, false)
})
const builtBotPreview = computed(() => {
  if (!hasPages.value) {
    return ''
  }
  const theme = activeTheme.value
  const html = theme && botHtml.value ? buildBot(botHtml.value, theme.manifest, pageState.value, buildSettings.value) : ''
  return withRelatedLinks(html, false)
})

const geoCountries = computed(() => parseCountryList(geoCountriesText.value))
const geoIsActive = computed(() => geoActive(geoMode.value, geoCountries.value))
const geoModeItems: { label: string, value: GeoMode }[] = [
  { label: 'Nonaktif', value: 'off' },
  { label: 'Blokir negara terpilih', value: 'block' },
  { label: 'Hanya izinkan negara terpilih', value: 'allow' }
]
const geoStatus = computed(() => {
  if (!geoIsActive.value) {
    return 'Geo blocking nonaktif: semua negara boleh membuka halaman.'
  }
  const list = geoCountries.value.join(', ')
  return geoMode.value === 'block'
    ? `Pengunjung dari ${list} menerima 403 untuk halaman ini.`
    : `Hanya pengunjung dari ${list} boleh membuka halaman ini; negara lain menerima 403.`
})
const htaccessContent = computed(
  () => geoHtaccessLines(geoMode.value, geoCountries.value, slug.value || 'page').join('\n')
)
const robotsTxtContent = computed(() => buildRobotsTxt(domainBase.value))
const cloakIsActive = computed(() => cloakOn.value && isAbsoluteHttpUrl(cloakUrl.value))

const previewUrl = computed(() => canonicalUrlFor(buildSettings.value))

// ---------------------------------------------------------------------------
// Manifest-driven field groups. Grouping is by field TYPE plus the four
// standard LPGen SEO keys (title / meta_description / canonical / amphtml)
// — no theme-specific field names are referenced anywhere.
// ---------------------------------------------------------------------------
const SEO_KEYS = ['title', 'meta_description', 'canonical', 'amphtml', 'amp_path', 'gtag_id']
const manifestFields = computed<ThemeField[]>(() => activeTheme.value?.manifest.fields ?? [])
const kontenFields = computed(() => manifestFields.value.filter(
  field => field.type !== 'image' && field.type !== 'select' && field.key !== 'asset_base' && !SEO_KEYS.includes(field.key)
))
const gambarFields = computed(() => manifestFields.value.filter(field => field.type === 'image'))
const seoFields = computed(() => manifestFields.value.filter(field => SEO_KEYS.includes(field.key)))
const desainFields = computed(() => manifestFields.value.filter(field => field.type === 'select'))

function fieldString(field: ThemeField): string {
  if (field.type === 'reviews' || field.type === 'faq') {
    return jsonDrafts[field.key] ?? ''
  }
  const value = pageState.value[field.key]
  return typeof value === 'string' ? value : (value === undefined || value === null ? '' : String(value))
}

function setField(field: ThemeField, value: string) {
  pageState.value[field.key] = value
}

function onJsonInput(field: ThemeField, value: string) {
  jsonDrafts[field.key] = value
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) {
      throw new Error('harus array')
    }
    pageState.value[field.key] = parsed
    jsonError.value = ''
  } catch {
    jsonError.value = `JSON ${field.label} tidak valid — perubahan belum diterapkan.`
  }
}

function imagePreviewSrc(field: ThemeField): string {
  return resolveImageValue(fieldString(field), previewAssetBase.value)
}

// ---------------------------------------------------------------------------
// Center preview: HTML / AMP / BOT tabs, device switch, popup toggle.
// The preview iframe renders the BUILT theme via srcdoc; edits are
// debounced so typing does not reload the 1 MB+ document per keystroke.
// Popup control uses postMessage, which the theme's own script listens
// for ({type:'lpgen-popup', action:'show'|'hide'}); the theme also posts
// back {action:'closed'} when its X / backdrop / Escape closes it.
// ---------------------------------------------------------------------------
const device = ref<'desktop' | 'mobile'>('desktop')
const view = ref<'html' | 'amp' | 'bot'>('html')
const popupVisible = ref(true)
const previewFrame = ref<HTMLIFrameElement | null>(null)
const previewKey = ref(0)

const viewTabs: TabsItem[] = [
  { label: 'HTML', icon: 'i-lucide-code', value: 'html' },
  { label: 'AMP', icon: 'i-lucide-zap', value: 'amp' },
  { label: 'BOT', icon: 'i-lucide-bot', value: 'bot' }
]

// Set once content loads (the watch below also refreshes it, debounced).
const previewHtml = ref('')

let previewTimer: ReturnType<typeof setTimeout> | undefined
watch([builtHtml, builtAmp, builtBotPreview, view], () => {
  clearTimeout(previewTimer)
  previewTimer = setTimeout(() => {
    previewHtml.value = view.value === 'amp' ? builtAmp.value : view.value === 'bot' ? builtBotPreview.value : builtHtml.value
  }, 350)
})

function sendPopupMessage(action: 'show' | 'hide') {
  previewFrame.value?.contentWindow?.postMessage({ type: 'lpgen-popup', action }, '*')
}

function onPreviewLoad() {
  const doc = previewFrame.value?.contentDocument
  if (doc && view.value === 'html') {
    // The template is a full product page; bring the gold hero card into
    // view INSIDE the iframe only. (scrollIntoView would also scroll the
    // outer editor page, because it scrolls all scrollable ancestors.)
    const hero = doc.querySelector('.lp-hero-card') as HTMLElement | null
    if (hero) {
      const top = hero.getBoundingClientRect().top + (doc.documentElement.scrollTop || doc.body.scrollTop) - 8
      doc.documentElement.scrollTop = top
      doc.body.scrollTop = top
    }
  }
  // Re-assert the toggle state: a fresh srcdoc re-arms the theme's own
  // 1.2 s auto-show timer, which respects the dismissed flag we set here.
  sendPopupMessage(popupVisible.value ? 'show' : 'hide')
}

function togglePopup() {
  popupVisible.value = !popupVisible.value
  sendPopupMessage(popupVisible.value ? 'show' : 'hide')
}

function reloadPreview() {
  previewKey.value++
}

if (import.meta.client) {
  window.addEventListener('message', (event) => {
    if (event.data?.type === 'lpgen-popup' && event.data?.action === 'closed') {
      popupVisible.value = false
    }
  })
}

// ---------------------------------------------------------------------------
// Generate / download (Blob — no server needed).
// ---------------------------------------------------------------------------
const toast = useToast()

function notify(title: string, description: string, icon = 'i-lucide-circle-check-big', color: 'success' | 'error' = 'success') {
  toast.add({ title, description, icon, color, duration: 8000 })
}

// Exports need at least one page; with an empty list they are blocked
// with a clear message instead of producing an empty file or ZIP.
function requirePages(): boolean {
  if (pages.value.length > 0) {
    return true
  }
  notify('Belum ada halaman', 'Tambah halaman atau buat dari Array dulu.', 'i-lucide-circle-x', 'error')
  return false
}

const copiedAt = ref('')
const buildChecks = computed(() => {
  const manifest = activeTheme.value?.manifest
  if (!manifest) {
    return null
  }
  const leaks = ['SULTANSLOT', 'RUMAH TOTO SLOT', 'SRIWIJAYATOTO', 'ttfootmassage']
  const leakHits = leaks.filter(word => builtHtml.value.toLowerCase().includes(word.toLowerCase()))
  return {
    htmlBytes: new Blob([builtHtml.value]).size,
    ampBytes: new Blob([builtAmp.value]).size,
    unresolvedHtml: findUnresolvedManifestTokens(builtHtml.value, manifest),
    unresolvedAmp: findUnresolvedManifestTokens(builtAmp.value, manifest),
    leakHits,
    ampHasPopup: /gacorPopup|popupOverlay|closeGacorPopup/i.test(builtAmp.value),
    ampOutboundToTujuan: (builtAmp.value.match(/href="https:\/\/tujuan\.example"/g) ?? []).length
  }
})

function downloadFile(name: string, content: string, mime = 'text/html;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadHtml() {
  if (!requirePages()) {
    return
  }
  const name = `${slug.value || 'page'}.html`
  downloadFile(name, builtHtmlDownload.value)
  notify('HTML diunduh', name, 'i-lucide-download')
}

function downloadAmp() {
  if (!requirePages()) {
    return
  }
  const name = `${slug.value || 'page'}-amp.html`
  downloadFile(name, builtAmpDownload.value)
  notify('AMP diunduh', name, 'i-lucide-download')
}

function downloadBot() {
  if (!requirePages()) {
    return
  }
  const name = `${slug.value || 'page'}-bot.html`
  downloadFile(name, builtBot.value)
  notify('BOT diunduh', name, 'i-lucide-bot')
}

function downloadHtaccess() {
  if (!requirePages()) {
    return
  }
  if (!geoIsActive.value) {
    return
  }
  downloadFile('.htaccess', `${htaccessContent.value}\n`, 'text/plain;charset=utf-8')
  notify('.htaccess diunduh', 'Aturan geo & cloaking aktif', 'i-lucide-download')
}

async function copyHtml() {
  if (!requirePages()) {
    return
  }
  try {
    await navigator.clipboard.writeText(builtHtml.value)
    copiedAt.value = new Date().toLocaleTimeString('id-ID')
    notify('HTML disalin', `${slug.value || 'page'}.html · ${copiedAt.value}`, 'i-lucide-copy')
  } catch {
    copiedAt.value = 'gagal'
    notify('Gagal menyalin HTML', 'Izin clipboard ditolak browser', 'i-lucide-circle-x', 'error')
  }
}

async function copyRobotsTxt() {
  try {
    await navigator.clipboard.writeText(robotsTxtContent.value)
    notify('robots.txt disalin', 'Tempel baris Sitemap ke robots.txt domain', 'i-lucide-copy')
  } catch {
    notify('Gagal menyalin robots.txt', 'Izin clipboard ditolak browser', 'i-lucide-circle-x', 'error')
  }
}

// Full outputs/ ZIP export (Generate tab): every page as HTML + AMP +
// per-page sitemap, shared assets, global sitemap, generated .htaccess.
function zipPages(): ZipPage[] {
  return (pages.value ?? []).map((page, i) => ({
    slug: page.slug,
    folder: page.folder,
    brand: page.brand,
    state: i === activePage.value ? pageState.value : page.state,
    theme: themeSlugOf(page)
  }))
}

function downloadSitemap() {
  if (!requirePages()) {
    return
  }
  // Sync the live editor state first, so the sitemap reflects what is
  // typed now and not a stored state from before the last edit.
  saveCurrentPage()
  downloadFile('sitemap.xml', globalSitemapXml(zipPages(), domainBase.value), 'application/xml;charset=utf-8')
  notify('Sitemap diunduh', 'sitemap.xml', 'i-lucide-map')
}

function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// One asset fetcher per theme slug, for the multi-theme ZIP.
function fetchThemeAsset(slug: string) {
  return async (relPath: string): Promise<ArrayBuffer | null> => {
    const res = await fetch(`/themes/${slug}/assets/${relPath}`)
    return res.ok ? await res.arrayBuffer() : null
  }
}

async function downloadZip() {
  if (!requirePages()) {
    return
  }
  const theme = activeTheme.value
  if (zipBusy.value || !theme || !templateHtml.value) {
    return
  }
  // Sync the live editor state first, so every page in the ZIP reflects
  // what is typed now and not a stored state from before the last edit.
  saveCurrentPage()
  zipBusy.value = true
  zipNote.value = 'Membuat ZIP…'
  try {
    const pages = zipPages()
    // Fetch the documents for every theme the pages use: the active
    // theme's are already loaded, the rest are fetched here. Each page
    // is built with its own theme in the ZIP; a theme whose documents
    // fail to load falls back to the active theme in the builder.
    const themeContents: Record<string, ZipThemeContent> = {}
    for (const slug of [...new Set(pages.map(page => page.theme ?? theme.manifest.slug))]) {
      if (slug === theme.manifest.slug) {
        themeContents[slug] = {
          templateHtml: templateHtml.value,
          ampHtml: ampHtmlResolved.value,
          ampShared: ampSource.value === 'shared',
          manifest: theme.manifest,
          assetFiles: assetFiles.value,
          fetchAsset: fetchThemeAsset(slug)
        }
      } else {
        const loaded = themeBySlug(slug)
        const content = await fetchThemeContent(slug)
        if (!loaded || !content.templateHtml) {
          continue
        }
        themeContents[slug] = {
          templateHtml: content.templateHtml,
          ampHtml: content.ampHtml ?? sharedAmpHtml.value,
          ampShared: !content.ampHtml,
          manifest: loaded.manifest,
          assetFiles: content.assetFiles,
          fetchAsset: fetchThemeAsset(slug)
        }
      }
    }
    const result = await buildOutputsZip({
      templateHtml: templateHtml.value,
      ampHtml: ampHtmlResolved.value,
      ampShared: ampSource.value === 'shared',
      manifest: theme.manifest,
      themes: themeContents,
      pages,
      domainBase: domainBase.value,
      domainTujuan: domainTarget.value,
      geoMode: geoMode.value,
      geoCountries: geoCountries.value,
      cloakOn: cloakOn.value,
      cloakUrl: cloakUrl.value,
      mobileAmpOn: mobileAmpOn.value,
      compressImages: compressImagesOn.value,
      internalLinksOn: internalLinksOn.value,
      internalLinkCount: internalLinkCount.value,
      assetFiles: assetFiles.value,
      fetchAsset: fetchThemeAsset(theme.manifest.slug)
    })
    downloadBlob('lpgen-outputs.zip', result.blob)
    const saved = result.savedBytes > 0 ? ` Hemat ${(result.savedBytes / 1024).toFixed(0)} KB dari kompresi gambar.` : ''
    zipNote.value = `ZIP dibuat: ${result.pageCount} halaman, ${result.assetCount} aset, ${result.fileCount} file.${saved}`
    notify('ZIP diunduh', `lpgen-outputs.zip · ${result.pageCount} halaman, ${result.fileCount} file`, 'i-lucide-archive')
  } catch {
    zipNote.value = 'Gagal membuat ZIP.'
    notify('Gagal membuat ZIP', 'Coba lagi atau periksa aset tema', 'i-lucide-circle-x', 'error')
  } finally {
    zipBusy.value = false
  }
}

// ---------------------------------------------------------------------------
// Left sidebar: pages (kept from the layout prototype).
// ---------------------------------------------------------------------------
const sitemapImport = ref('<urlset>...\n<loc>https://contoh.id/halaman</loc>\n</urlset>')

// Sitemap text import (sidebar) + Array tab.
const sitemapNote = ref('')
const arrayText = ref('')
const arrayFileName = ref('')
const selectedPhrases = ref<Set<string>>(new Set())

const arrayPhrases = computed(() => parseArrayText(arrayText.value))

const currentBrand = computed(() => {
  const page = pages.value?.[activePage.value]
  const brand = page?.brand ?? pageState.value.brand
  return typeof brand === 'string' ? brand : ''
})

function importSitemapText() {
  const locs = extractLocs(sitemapImport.value)
  let added = 0
  for (const url of locs) {
    addPage({ slug: slugFromUrl(url), brand: currentBrand.value, state: {} })
    added++
  }
  sitemapNote.value = added ? `${added} halaman ditambahkan.` : 'Tidak ada <loc> yang ditemukan.'
}

function onArrayFile(event: Event) {
  const file = (event.target as HTMLInputElement | null)?.files?.[0]
  if (!file) {
    return
  }
  arrayFileName.value = file.name
  file.text().then((text) => {
    arrayText.value = text
  })
}

function togglePhrase(phrase: string, checked: boolean) {
  const next = new Set(selectedPhrases.value)
  if (checked) {
    next.add(phrase)
  } else {
    next.delete(phrase)
  }
  selectedPhrases.value = next
}

function selectAllPhrases() {
  selectedPhrases.value = new Set(arrayPhrases.value)
}

function selectNoPhrases() {
  selectedPhrases.value = new Set()
}

// The Array spin preview: one row per selected phrase and theme, with its
// spun pool values. It regenerates when the selection or the theme choice
// changes, so it always shows what creating the pages would use right now.
// Re-spinning re-rolls the random picks without moving the pool indexes.
type ArrayPageRow = ArrayPreviewRow & { theme: string }
const arrayPreview = ref<ArrayPageRow[]>([])

function previewThemeSlugs(): string[] {
  return arrayAllThemes.value
    ? themes.map(theme => theme.manifest.slug)
    : [arrayThemeSlug.value || activeThemeSlug.value]
}

function generateArrayPreview() {
  const selected = arrayPhrases.value.filter(phrase => selectedPhrases.value.has(phrase))
  if (poolOrder.value === 'random') {
    // Random mode deals shuffled decks: one theme deck per theme, one
    // brand deck across the whole batch. A deck never repeats inside
    // itself; a batch bigger than a pool reshuffles that deck.
    const themeSlugs = previewThemeSlugs()
    const total = selected.length * themeSlugs.length
    const brandDeal = dealLineIndexes(brandPool.value.length, total)
    let brandCursor = 0
    // A typed brand ignores the brand deck, so its reshuffle never warns.
    let reshuffled = activeCustomBrand.value ? false : brandDeal.reshuffled
    const rows: ArrayPageRow[] = []
    for (const themeSlug of themeSlugs) {
      const pools = poolSetFor(themeSlug)
      const themeDeal = dealLineIndexes(shortestThemePoolLength(pools), selected.length)
      if (themeDeal.reshuffled) {
        reshuffled = true
      }
      const themeRows = previewArrayPages(
        pools,
        selected,
        0,
        0,
        currentBrand.value,
        {
          themeIndexes: themeDeal.indexes,
          brandIndexes: brandDeal.indexes.slice(brandCursor, brandCursor + selected.length),
          customBrand: activeCustomBrand.value
        }
      )
      for (const row of themeRows) {
        rows.push({ ...row, theme: themeSlug })
      }
      brandCursor += selected.length
    }
    arrayPreview.value = rows
    randomReshuffled.value = reshuffled
    return
  }
  randomReshuffled.value = false
  let brandOffset = 0
  const rows: ArrayPageRow[] = []
  for (const themeSlug of previewThemeSlugs()) {
    const themeRows = previewArrayPages(
      poolSetFor(themeSlug),
      selected,
      poolIndexByTheme.value[themeSlug] ?? 0,
      brandPoolIndex.value + brandOffset,
      currentBrand.value,
      { customBrand: activeCustomBrand.value }
    )
    for (const row of themeRows) {
      rows.push({ ...row, theme: themeSlug })
    }
    brandOffset += themeRows.length
  }
  arrayPreview.value = rows
}

watch([selectedPhrases, arrayThemeSlug, arrayAllThemes, poolOrder, brandMode], () => {
  generateArrayPreview()
})

// Typing the brand only relabels the preview rows. Re-spinning on every
// keystroke would re-roll the titles too. Clearing the field deals pool
// brands again, which needs a fresh preview.
watch(customBrand, () => {
  if (brandMode.value !== 'custom') {
    return
  }
  const brand = activeCustomBrand.value
  if (brand) {
    arrayPreview.value = arrayPreview.value.map(row => ({ ...row, brand }))
  } else {
    generateArrayPreview()
  }
})

function createPagesFromArray() {
  const selected = arrayPhrases.value.filter(phrase => selectedPhrases.value.has(phrase))
  if (selected.length === 0) {
    return
  }
  const expected = previewThemeSlugs().flatMap(themeSlug => selected.map(phrase => `${themeSlug}:${phrase}`))
  const actual = arrayPreview.value.map(row => `${row.theme}:${row.phrase}`)
  if (expected.length !== actual.length || !expected.every((key, i) => key === actual[i])) {
    generateArrayPreview()
  }
  if (arrayPreview.value.length > 50) {
    notify('Membuat banyak halaman', `${arrayPreview.value.length} halaman dibuat sekaligus. Draft dan ZIP bisa jadi berat di atas 50 halaman.`, 'i-lucide-triangle-alert')
  }
  const themeCounts: Record<string, number> = {}
  for (const row of arrayPreview.value) {
    const manifest = themeBySlug(row.theme)?.manifest
    if (!manifest) {
      continue
    }
    const descField = fieldByKey(manifest, 'description') ?? fieldByKey(manifest, 'deskripsi')
    const h1Field = fieldByKey(manifest, 'h1')
    const state: Partial<PageState> = { title: row.title }
    // The template uses identical title and H1 copy, so the spun title
    // fills both. Both stay editable on their own afterwards.
    if (h1Field) {
      state.h1 = row.title
    }
    if (row.meta) {
      state.meta_description = row.meta
    }
    if (row.description && descField) {
      state[descField.key] = row.description
    }
    addPage({ slug: slugify(row.phrase), brand: row.brand, state, theme: row.theme })
    themeCounts[row.theme] = (themeCounts[row.theme] ?? 0) + 1
  }
  // Random draws do not consume the sequential indexes, so they stay
  // where they were. Sequential mode advances them as before.
  if (poolOrder.value === 'random') {
    if (randomReshuffled.value) {
      poolNote.value = 'Acak: halaman lebih banyak dari isi pool, baris diulang setelah diacak ulang.'
    }
  } else {
    for (const [themeSlug, count] of Object.entries(themeCounts)) {
      poolIndexByTheme.value[themeSlug] = (poolIndexByTheme.value[themeSlug] ?? 0) + count
    }
    // A typed brand never consumed the pool, so its index stays put.
    if (!activeCustomBrand.value) {
      brandPoolIndex.value += arrayPreview.value.length
    }
    // A theme whose index reached its shortest pool reuses line 1 from now on.
    const wrapped = Object.keys(themeCounts).filter(themeSlug =>
      themePoolWrapped(themePools.value[themeSlug] ?? emptyThemePoolSet(), poolIndexByTheme.value[themeSlug] ?? 0))
    if (wrapped.length > 0) {
      poolNote.value = wrapped.map(themeSlug => `Pool ${themeName(themeSlug)} habis, mengulang dari baris 1.`).join(' ')
    }
  }
  selectedPhrases.value = new Set()
  arrayPreview.value = []
}

function onLinkCountInput(value: string) {
  const n = Math.round(Number(value))
  internalLinkCount.value = Number.isFinite(n) ? Math.min(20, Math.max(1, n)) : 5
}

// --- Right panel: tabs ---
const panelTabs = [
  { label: 'Konten', value: 'konten', icon: 'i-lucide-file-text' },
  { label: 'Desain', value: 'desain', icon: 'i-lucide-palette' },
  { label: 'Gambar', value: 'gambar', icon: 'i-lucide-image' },
  { label: 'SEO', value: 'seo', icon: 'i-lucide-search' },
  { label: 'Generate', value: 'generate', icon: 'i-lucide-zap' },
  { label: 'Array', value: 'array', icon: 'i-lucide-list' }
]
const activePanel = ref('konten')
</script>

<template>
  <div class="flex min-h-screen flex-col bg-muted/40 text-default lg:h-screen lg:overflow-hidden">
    <!-- ================= Top bar ================= -->
    <header class="sticky top-0 z-40 shrink-0 border-b border-default bg-white/95 backdrop-blur">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        <div class="flex items-center gap-2 text-base font-bold">
          <UIcon
            name="i-lucide-layout-template"
            class="size-5 text-primary"
          />
          LP Generator
        </div>

        <label class="flex items-center gap-2">
          <span class="whitespace-nowrap text-xs text-muted">Domain dasar</span>
          <UInput
            v-model="domainBase"
            class="w-52"
          />
        </label>

        <label class="flex items-center gap-2">
          <span class="whitespace-nowrap text-xs text-muted">Domain tujuan</span>
          <UInput
            v-model="domainTarget"
            class="w-52"
          />
        </label>

        <div class="ms-auto flex flex-wrap items-center gap-2">
          <UButton
            icon="i-lucide-download"
            label="Download HTML"
            color="neutral"
            variant="outline"
            :disabled="!hasPages"
            @click="downloadHtml"
          />
          <UButton
            icon="i-lucide-zap"
            label="Download AMP"
            color="neutral"
            variant="outline"
            :disabled="!hasPages"
            @click="downloadAmp"
          />
          <UButton
            icon="i-lucide-bot"
            label="Download BOT"
            color="neutral"
            variant="outline"
            :disabled="!hasPages"
            @click="downloadBot"
          />
          <UButton
            icon="i-lucide-copy"
            label="Copy HTML"
            color="neutral"
            variant="outline"
            :disabled="!hasPages"
            @click="copyHtml"
          />
        </div>
      </div>
    </header>

    <!-- ================= Main 3 columns ================= -->
    <div class="flex min-h-0 flex-1 flex-col items-start gap-4 p-4 lg:flex-row lg:items-stretch lg:overflow-hidden">
      <!-- ========== Left sidebar ========== -->
      <aside class="w-full shrink-0 space-y-3 lg:min-h-0 lg:w-64 lg:overflow-y-auto">
        <div class="rounded-lg border border-default bg-white p-3">
          <h2 class="mb-2 text-sm font-semibold">
            Halaman
          </h2>
          <div class="space-y-1.5">
            <div
              v-for="(page, i) in pages"
              :key="page.slug"
              class="flex items-stretch gap-1"
            >
              <button
                type="button"
                class="min-w-0 flex-1 rounded-md border px-3 py-2 text-left transition-colors"
                :class="activePage === i
                  ? 'border-primary/60 bg-primary/10'
                  : 'border-default bg-white hover:bg-muted/50'"
                @click="selectPage(i)"
              >
                <span class="block truncate text-sm font-semibold">/{{ page.slug }}/</span>
                <span class="block truncate text-xs text-muted">{{ page.brand }}</span>
              </button>
              <UButton
                :icon="confirmDeleteIndex === i ? 'i-lucide-check' : 'i-lucide-trash-2'"
                :label="confirmDeleteIndex === i ? 'Hapus?' : ''"
                :color="confirmDeleteIndex === i ? 'error' : 'neutral'"
                variant="ghost"
                :aria-label="`Hapus halaman ${page.slug}`"
                class="shrink-0 self-center"
                @click="onDeletePageClick(i)"
              />
            </div>
          </div>

          <UButton
            icon="i-lucide-plus"
            label="Tambah halaman"
            color="primary"
            variant="soft"
            block
            class="mt-3"
            @click="addPage()"
          />
          <div class="mt-2 space-y-1.5">
            <UButton
              :icon="confirmDeleteAll ? 'i-lucide-check' : 'i-lucide-trash-2'"
              :label="confirmDeleteAll ? 'Hapus semua?' : 'Hapus semua'"
              :color="confirmDeleteAll ? 'error' : 'neutral'"
              variant="ghost"
              block
              :disabled="!hasPages"
              @click="onDeleteAllClick"
            />
            <UButton
              icon="i-lucide-rotate-ccw"
              label="Reset draf"
              color="neutral"
              variant="ghost"
              block
              @click="resetDraft"
            />
            <UButton
              icon="i-lucide-settings-2"
              label="Reset pengaturan"
              color="neutral"
              variant="ghost"
              block
              @click="resetSettings"
            />
            <UButton
              icon="i-lucide-archive-restore"
              label="Pulihkan cadangan"
              color="neutral"
              variant="ghost"
              block
              :disabled="!hasBackup"
              @click="restoreBackup"
            />
            <p
              v-if="restoreNote"
              class="text-xs text-muted"
            >
              {{ restoreNote }}
            </p>
          </div>
        </div>

        <div class="rounded-lg border border-default bg-white p-3">
          <h2 class="text-sm font-semibold">
            Impor Sitemap
          </h2>
          <p class="mt-1 text-xs text-muted">
            Tempel isi sitemap.xml. Setiap loc menjadi draf halaman baru dengan slug dari path terakhir.
          </p>
          <UTextarea
            v-model="sitemapImport"
            :rows="3"
            class="mt-2 w-full"
          />
          <UButton
            icon="i-lucide-file-text"
            label="Impor dari Teks"
            color="primary"
            variant="soft"
            block
            class="mt-2"
            @click="importSitemapText"
          />
          <p
            v-if="sitemapNote"
            class="mt-1 text-xs text-muted"
          >
            {{ sitemapNote }}
          </p>
        </div>
      </aside>

      <!-- ========== Center: preview ========== -->
      <main class="min-w-0 flex-1 space-y-3 lg:flex lg:min-h-0 lg:flex-col lg:overflow-y-auto">
        <div class="flex shrink-0 flex-wrap items-center gap-2">
          <UInput
            :model-value="previewUrl"
            icon="i-lucide-lock"
            class="min-w-56 flex-1"
            readonly
          />

          <div class="flex overflow-hidden rounded-lg border border-default">
            <UButton
              icon="i-lucide-monitor"
              label="Desktop"
              :color="device === 'desktop' ? 'primary' : 'neutral'"
              :variant="device === 'desktop' ? 'solid' : 'ghost'"
              @click="device = 'desktop'"
            />
            <UButton
              icon="i-lucide-smartphone"
              label="Ponsel"
              :color="device === 'mobile' ? 'primary' : 'neutral'"
              :variant="device === 'mobile' ? 'solid' : 'ghost'"
              @click="device = 'mobile'"
            />
          </div>

          <UTabs
            v-model="view"
            :items="viewTabs"
            class="w-auto"
            :ui="{ list: 'w-auto' }"
          />
          <span
            v-if="view === 'amp'"
            class="text-xs text-muted"
          >AMP: {{ ampSource === 'theme' ? 'tema' : ampSource === 'shared' ? 'bersama' : 'tidak ada' }}</span>

          <UButton
            icon="i-lucide-refresh-cw"
            label="Muat ulang"
            color="neutral"
            variant="outline"
            @click="reloadPreview"
          />
          <UButton
            :icon="popupVisible ? 'i-lucide-eye' : 'i-lucide-eye-off'"
            :label="popupVisible ? 'Popup: Tampil' : 'Popup: Sembunyi'"
            color="neutral"
            variant="outline"
            @click="togglePopup"
          />
        </div>

        <!-- Preview pane: the BUILT theme -->
        <div
          class="overflow-hidden rounded-xl border border-default bg-white shadow-sm lg:flex lg:min-h-0 lg:flex-1 lg:flex-col"
          :class="device === 'mobile' ? 'mx-auto w-[390px] max-w-full' : 'w-full'"
        >
          <iframe
            v-if="hasPages && ((view !== 'bot' && templateHtml) || (view === 'bot' && botHtml))"
            :key="`${view}-${previewKey}`"
            ref="previewFrame"
            title="Pratinjau tema"
            :srcdoc="previewHtml"
            class="block h-[720px] w-full border-0 bg-white lg:h-auto lg:min-h-0 lg:flex-1"
            @load="onPreviewLoad"
          />
          <div
            v-else-if="!hasPages"
            class="flex h-[720px] items-center justify-center p-6 text-center lg:h-auto lg:min-h-0 lg:flex-1"
          >
            <p class="max-w-md text-sm text-muted">
              Belum ada halaman. Tambah halaman dari sidebar, atau buat halaman dari tab Array.
            </p>
          </div>
          <div
            v-else-if="view !== 'bot'"
            class="flex h-[720px] items-center justify-center p-6 text-center lg:h-auto lg:min-h-0 lg:flex-1"
          >
            <p class="max-w-md text-sm text-muted">
              {{ themeLoading ? 'Memuat tema Midas…' : 'Template tema belum termuat.' }}
            </p>
          </div>
          <div
            v-else
            class="flex h-[720px] items-center justify-center p-6 text-center lg:h-auto lg:min-h-0 lg:flex-1"
          >
            <p class="max-w-md text-sm text-muted">
              Tema {{ activeTheme?.manifest.name ?? '' }} belum membawa template BOT
              (tidak ada <code>bot.html</code> di folder tema), jadi tab BOT belum
              menampilkan pratinjau. HTML dan AMP sudah bisa dibangun dan diunduh.
            </p>
          </div>
        </div>

        <p class="shrink-0 text-xs text-muted">
          Pratinjau memakai HTML hasil build dari tema {{ activeTheme?.manifest.name ?? '' }}
          ({{ activeTheme?.manifest.slug ?? '' }}) dan diperbarui otomatis setelah Anda mengedit.
          <span v-if="copiedAt">HTML disalin {{ copiedAt }}.</span>
        </p>
      </main>

      <!-- ========== Right panel (manifest-driven) ========== -->
      <aside class="w-full shrink-0 lg:flex lg:min-h-0 lg:w-96 lg:flex-col lg:overflow-hidden">
        <div class="grid shrink-0 grid-cols-3 gap-1.5">
          <button
            v-for="tab in panelTabs"
            :key="tab.value"
            type="button"
            class="flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-xs font-medium transition-colors"
            :class="activePanel === tab.value
              ? 'border-primary/60 bg-primary/10 text-primary'
              : 'border-default bg-white text-default hover:bg-muted/50'"
            @click="activePanel = tab.value"
          >
            <UIcon
              :name="tab.icon"
              class="size-5"
            />
            {{ tab.label }}
          </button>
        </div>
        <div class="min-h-0 flex-1 lg:overflow-y-auto">
          <div v-if="hasPages && activePanel === 'konten'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Konten — {{ activeTheme?.manifest.name ?? '' }}
                  </h3>
                  <p class="mt-0.5 text-xs text-muted">
                    Kolom di bawah dibuat dari manifest tema ({{ manifestFields.length }} kolom).
                    Token {brand} di nilai bawaan otomatis diganti brand saat generate.
                  </p>
                </template>

                <div class="space-y-3">
                  <div>
                    <label class="mb-1 block text-xs font-medium">Slug</label>
                    <UInput
                      v-model="slug"
                      class="w-full"
                    />
                    <p class="mt-1 text-xs text-muted">
                      URL langsung: {{ previewUrl }}
                    </p>
                  </div>

                  <div>
                    <label class="mb-1 block text-xs font-medium">Folder Deploy</label>
                    <UInput
                      v-model="folder"
                      placeholder="promo"
                      class="w-full"
                    />
                    <p class="mt-1 text-xs text-muted">
                      Jalur deploy di server (mis. wp-content/directions). Halaman dan folder aset ditaruh di folder ini; .htaccess memetakan URL slug ke folder ini. URL halaman tetap /slug/ dan ZIP tetap menaruh halaman di folder slug. Garis miring di awal dan akhir dihapus otomatis.
                    </p>
                  </div>

                  <div
                    v-for="field in kontenFields"
                    :key="field.key"
                  >
                    <label class="mb-1 block text-xs font-medium">{{ field.label }}</label>
                    <UInput
                      v-if="field.type === 'text' || field.type === 'url'"
                      :model-value="fieldString(field)"
                      :type="field.type === 'url' ? 'url' : 'text'"
                      class="w-full"
                      @update:model-value="setField(field, String($event ?? ''))"
                    />
                    <UTextarea
                      v-else-if="field.type === 'textarea'"
                      :model-value="fieldString(field)"
                      :rows="3"
                      class="w-full"
                      @update:model-value="setField(field, String($event ?? ''))"
                    />
                    <UTextarea
                      v-else-if="field.type === 'reviews' || field.type === 'faq'"
                      :model-value="fieldString(field)"
                      :rows="8"
                      class="w-full font-mono text-xs"
                      @update:model-value="onJsonInput(field, String($event ?? ''))"
                    />
                    <UInput
                      v-else
                      :model-value="fieldString(field)"
                      class="w-full"
                      @update:model-value="setField(field, String($event ?? ''))"
                    />
                    <p
                      v-if="field.hint"
                      class="mt-1 text-xs text-muted"
                    >
                      {{ field.hint }}
                    </p>
                  </div>
                  <p
                    v-if="jsonError"
                    class="text-xs text-error"
                  >
                    {{ jsonError }}
                  </p>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="hasPages && activePanel === 'desain'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Desain — {{ activeTheme?.manifest.name ?? '' }}
                  </h3>
                </template>
                <div class="space-y-3">
                  <div>
                    <label class="mb-1 block text-xs font-medium">Tema</label>
                    <div class="grid grid-cols-3 gap-2">
                      <button
                        v-for="theme in themes"
                        :key="theme.manifest.slug"
                        type="button"
                        class="flex flex-col items-center gap-1.5 rounded-xl border p-3 transition hover:border-primary"
                        :class="activeThemeSlug === theme.manifest.slug ? 'border-primary bg-primary/5 ring-2 ring-primary' : 'border-default'"
                        @click="setActivePageTheme(theme.manifest.slug)"
                      >
                        <span class="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-lg font-bold text-primary">{{ theme.manifest.name.charAt(0) }}</span>
                        <span class="text-xs font-medium">{{ theme.manifest.name }}</span>
                      </button>
                    </div>
                    <p class="mt-1 text-xs text-muted">
                      Mengganti tema mengatur ulang isi halaman ini ke default tema dan memuat ulang preview. Halaman lain tidak berubah.
                    </p>
                  </div>
                  <div
                    v-for="field in desainFields"
                    :key="field.key"
                  >
                    <label class="mb-1 block text-xs font-medium">{{ field.label }}</label>
                    <div class="flex flex-wrap gap-2">
                      <button
                        v-for="option in field.options ?? []"
                        :key="option.value"
                        type="button"
                        :title="option.label"
                        :aria-label="option.label"
                        :style="{ backgroundColor: option.value }"
                        class="size-9 rounded-full border border-default transition hover:scale-110"
                        :class="fieldString(field) === option.value ? 'scale-110 ring-2 ring-primary' : ''"
                        @click="setField(field, option.value)"
                      />
                    </div>
                    <p class="mt-1 text-xs text-muted">
                      {{ (field.options ?? []).find(option => option.value === fieldString(field))?.label ?? '' }}
                    </p>
                    <p
                      v-if="field.hint"
                      class="mt-1 text-xs text-muted"
                    >
                      {{ field.hint }}
                    </p>
                  </div>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="hasPages && activePanel === 'gambar'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Gambar — {{ activeTheme?.manifest.name ?? '' }}
                  </h3>
                  <p class="mt-0.5 text-xs text-muted">
                    Nama file saja (mis. slot777.webp) otomatis di-resolve ke folder aset tema.
                  </p>
                </template>
                <div class="space-y-4">
                  <div
                    v-for="field in gambarFields"
                    :key="field.key"
                    class="flex items-start gap-3"
                  >
                    <img
                      :src="imagePreviewSrc(field)"
                      :alt="field.label"
                      class="size-16 shrink-0 rounded-lg border border-default object-cover"
                    >
                    <div class="min-w-0 flex-1">
                      <label class="mb-1 block text-xs font-medium">{{ field.label }}</label>
                      <UInput
                        :model-value="fieldString(field)"
                        class="w-full"
                        @update:model-value="setField(field, String($event ?? ''))"
                      />
                      <p
                        v-if="field.hint"
                        class="mt-1 text-xs text-muted"
                      >
                        {{ field.hint }}
                      </p>
                    </div>
                  </div>
                  <p
                    v-if="!gambarFields.length"
                    class="text-sm text-muted"
                  >
                    Tema ini tidak mendeklarasikan kolom gambar.
                  </p>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="hasPages && activePanel === 'seo'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    SEO — {{ activeTheme?.manifest.name ?? '' }}
                  </h3>
                </template>
                <div class="space-y-3">
                  <div
                    v-for="field in seoFields"
                    :key="field.key"
                  >
                    <label class="mb-1 block text-xs font-medium">{{ field.label }}</label>
                    <UTextarea
                      v-if="field.type === 'textarea'"
                      :model-value="fieldString(field)"
                      :rows="3"
                      class="w-full"
                      @update:model-value="setField(field, String($event ?? ''))"
                    />
                    <UInput
                      v-else
                      :model-value="fieldString(field)"
                      :type="field.type === 'url' ? 'url' : 'text'"
                      class="w-full"
                      @update:model-value="setField(field, String($event ?? ''))"
                    />
                    <p
                      v-if="field.hint"
                      class="mt-1 text-xs text-muted"
                    >
                      {{ field.hint }}
                    </p>
                  </div>
                  <p
                    v-if="!seoFields.length"
                    class="text-sm text-muted"
                  >
                    Tema ini tidak mendeklarasikan kolom SEO.
                  </p>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="hasPages && activePanel === 'generate'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Generate &amp; ekspor
                  </h3>
                </template>
                <div class="space-y-3">
                  <div
                    v-if="buildChecks"
                    class="space-y-1 text-xs"
                  >
                    <p>HTML: {{ buildChecks.htmlBytes.toLocaleString('id-ID') }} byte · token manifest belum ter-resolve: {{ buildChecks.unresolvedHtml.length }}</p>
                    <p>AMP: {{ buildChecks.ampBytes.toLocaleString('id-ID') }} byte · token manifest belum ter-resolve: {{ buildChecks.unresolvedAmp.length }}</p>
                    <p>Sumber AMP: {{ ampSource === 'theme' ? 'tema' : ampSource === 'shared' ? 'bersama' : 'tidak ada' }}</p>
                    <p>Brand leak di HTML: {{ buildChecks.leakHits.length ? buildChecks.leakHits.join(', ') : 'tidak ada' }}</p>
                    <p>Popup di AMP: {{ buildChecks.ampHasPopup ? 'ADA (tidak boleh)' : 'tidak ada' }}</p>
                    <p>Link AMP ke domain tujuan: {{ buildChecks.ampOutboundToTujuan }}×</p>
                  </div>
                  <UButton
                    icon="i-lucide-download"
                    label="Download HTML"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!hasPages"
                    @click="downloadHtml"
                  />
                  <UButton
                    icon="i-lucide-zap"
                    label="Download AMP"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!hasPages"
                    @click="downloadAmp"
                  />
                  <UButton
                    icon="i-lucide-bot"
                    label="Download BOT"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!hasPages"
                    @click="downloadBot"
                  />
                  <UButton
                    icon="i-lucide-map"
                    label="Download sitemap.xml"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!hasPages"
                    @click="downloadSitemap"
                  />
                  <USwitch
                    v-model="compressImagesOn"
                    label="Kompres gambar di ZIP (JPEG/WebP/GIF)"
                  />
                  <p class="mt-1 text-xs text-muted">
                    {{ compressImagesOn ? 'Aktif: gambar di ZIP dikompres ulang dengan nama file yang sama; GIF yang sudah optimal tidak berubah.' : 'Nonaktif: aset disalin apa adanya ke ZIP.' }}
                  </p>
                  <UButton
                    icon="i-lucide-archive"
                    label="Download ZIP (outputs/)"
                    color="neutral"
                    variant="outline"
                    block
                    :loading="zipBusy"
                    :disabled="!hasPages"
                    @click="downloadZip"
                  />
                  <p
                    v-if="zipNote"
                    class="text-xs text-muted"
                  >
                    {{ zipNote }}
                  </p>
                  <UButton
                    icon="i-lucide-copy"
                    label="Copy HTML"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!hasPages"
                    @click="copyHtml"
                  />
                  <p class="text-xs text-muted">
                    File unduhan memakai asset base relatif (assets/).
                  </p>
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    robots.txt
                  </h3>
                </template>
                <div class="space-y-3">
                  <UTextarea
                    :model-value="robotsTxtContent"
                    :rows="4"
                    readonly
                    class="w-full font-mono text-xs"
                  />
                  <UButton
                    icon="i-lucide-copy"
                    label="Copy robots.txt"
                    color="neutral"
                    variant="outline"
                    block
                    @click="copyRobotsTxt"
                  />
                  <p class="text-xs text-muted">
                    Perhatian. Kalau domain sudah punya robots.txt, misalnya dari WordPress, jangan timpa file itu. Salin baris Sitemap di atas ke robots.txt yang sudah ada. Satu robots.txt boleh berisi beberapa baris Sitemap, satu baris untuk tiap sitemap. File robots.txt di ZIP ini hanya untuk digabung, bukan untuk menimpa.
                  </p>
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Geo blocking &amp; cloaking
                  </h3>
                </template>
                <div class="space-y-3">
                  <div>
                    <label class="mb-1 block text-xs font-medium">Mode geo blocking</label>
                    <USelect
                      v-model="geoMode"
                      :items="geoModeItems"
                      class="w-full"
                    />
                    <p class="mt-1 text-xs text-muted">
                      {{ geoStatus }}
                    </p>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium">Kode negara (2 huruf, pisah koma)</label>
                    <UInput
                      v-model="geoCountriesText"
                      placeholder="ID, SG, MY"
                      class="w-full"
                    />
                    <p class="mt-1 text-xs text-muted">
                      Contoh: ID, SG, MY. Kode tidak valid diabaikan.
                    </p>
                  </div>
                  <UButton
                    icon="i-lucide-download"
                    label="Download .htaccess (geo)"
                    color="neutral"
                    variant="outline"
                    block
                    :disabled="!geoIsActive"
                    @click="downloadHtaccess"
                  />
                  <USwitch
                    v-model="cloakOn"
                    label="Cloaking: arahkan pengunjung manusia ke URL tujuan"
                  />
                  <div>
                    <label class="mb-1 block text-xs font-medium">URL tujuan cloaking</label>
                    <UInput
                      v-model="cloakUrl"
                      type="url"
                      placeholder="https://tujuan.example/"
                      class="w-full"
                    />
                    <p class="mt-1 text-xs text-muted">
                      {{ cloakIsActive ? 'Cloaking aktif: file HTML unduhan akan mengarahkan manusia (bukan bot) ke URL ini.' : 'Isi URL absolut (http:// atau https://) untuk mengaktifkan cloaking.' }}
                    </p>
                  </div>
                  <USwitch
                    v-model="mobileAmpOn"
                    label="Alihkan pengunjung mobile ke AMP lewat .htaccess"
                  />
                  <p class="mt-1 text-xs text-muted">
                    {{ mobileAmpOn ? 'Aktif: .htaccess di ZIP mengarahkan pengunjung mobile (bukan bot) ke path AMP halaman.' : 'Nonaktif: tidak ada aturan mobile AMP di .htaccess.' }}
                  </p>
                  <p class="text-xs text-muted">
                    Geo blocking butuh server (aturan .htaccess memakai Cloudflare CF-IPCountry atau GeoIP) dan tidak berpengaruh di pratinjau. Cloaking hanya ada di file HTML yang diunduh — pratinjau, AMP, dan halaman BOT tidak diarahkan.
                  </p>
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Internal link
                  </h3>
                </template>
                <div class="space-y-3">
                  <USwitch
                    v-model="internalLinksOn"
                    label="Tautkan halaman satu sama lain (Halaman Terkait)"
                  />
                  <div>
                    <label class="mb-1 block text-xs font-medium">Jumlah link per halaman</label>
                    <UInput
                      :model-value="String(internalLinkCount)"
                      type="number"
                      min="1"
                      max="20"
                      class="w-full"
                      @update:model-value="onLinkCountInput(String($event ?? ''))"
                    />
                    <p class="mt-1 text-xs text-muted">
                      {{ internalLinksOn ? `Aktif: tiap halaman menautkan ke ${internalLinkCount} halaman berikut (melingkar). Blok disisipkan sebelum tag penutup body di HTML, BOT, dan AMP.` : 'Nonaktif: tidak ada blok link antar halaman.' }}
                    </p>
                  </div>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="!hasPages && activePanel !== 'array'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Belum ada halaman
                  </h3>
                </template>
                <div class="space-y-3">
                  <p class="text-sm text-muted">
                    Daftar halaman kosong. Tambah halaman dari sidebar, atau buat halaman dari tab Array.
                  </p>
                  <UButton
                    icon="i-lucide-plus"
                    label="Tambah halaman"
                    color="primary"
                    variant="soft"
                    block
                    @click="addPage()"
                  />
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="activePanel === 'array'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Array keyword
                  </h3>
                  <p class="mt-0.5 text-xs text-muted">
                    Sebar keyword dari array.txt: tempel frasa (satu per baris) atau unggah file array.txt. File tidak disimpan di repo.
                  </p>
                </template>
                <div class="space-y-3">
                  <div>
                    <label class="mb-1 block text-xs font-medium">Frasa keyword (satu per baris)</label>
                    <UTextarea
                      v-model="arrayText"
                      :rows="6"
                      placeholder="toto 4d&#10;slot gacor hari ini"
                      class="w-full"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium">Unggah array.txt</label>
                    <input
                      type="file"
                      accept=".txt,text/plain"
                      class="block w-full text-xs"
                      @change="onArrayFile"
                    >
                    <p
                      v-if="arrayFileName"
                      class="mt-1 text-xs text-muted"
                    >
                      {{ arrayFileName }} dimuat ke kolom di atas.
                    </p>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium">Tema untuk halaman baru</label>
                    <div class="flex flex-wrap gap-2">
                      <button
                        v-for="theme in themes"
                        :key="theme.manifest.slug"
                        type="button"
                        class="rounded-lg border px-3 py-1.5 text-xs font-medium"
                        :class="arrayThemeSlug === theme.manifest.slug && !arrayAllThemes ? 'border-primary bg-primary/10 text-primary' : 'border-default text-muted'"
                        @click="arrayThemeSlug = theme.manifest.slug; arrayAllThemes = false"
                      >
                        {{ theme.manifest.name }}
                      </button>
                    </div>
                    <label class="mt-2 flex cursor-pointer items-center gap-2 text-xs">
                      <UCheckbox
                        :model-value="arrayAllThemes"
                        @update:model-value="arrayAllThemes = Boolean($event)"
                      />
                      Satu keyword ke semua tema
                    </label>
                    <p class="mt-1 text-xs text-muted">
                      Satu frasa membuat satu halaman per tema, tiap tema memakai pool-nya sendiri.
                    </p>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium">Urutan pool</label>
                    <div class="flex flex-wrap gap-2">
                      <button
                        type="button"
                        class="rounded-lg border px-3 py-1.5 text-xs font-medium"
                        :class="poolOrder === 'sequential' ? 'border-primary bg-primary/10 text-primary' : 'border-default text-muted'"
                        @click="poolOrder = 'sequential'"
                      >
                        Berurutan
                      </button>
                      <button
                        type="button"
                        class="rounded-lg border px-3 py-1.5 text-xs font-medium"
                        :class="poolOrder === 'random' ? 'border-primary bg-primary/10 text-primary' : 'border-default text-muted'"
                        @click="poolOrder = 'random'"
                      >
                        Acak
                      </button>
                    </div>
                    <p class="mt-1 text-xs text-muted">
                      Berurutan memakai baris berikutnya dari tiap pool. Acak mengundi baris tanpa pengulangan dalam satu batch.
                    </p>
                    <p
                      v-if="poolOrder === 'random' && randomReshuffled"
                      class="mt-1 text-xs text-warning"
                    >
                      Acak: halaman lebih banyak dari isi pool, baris diulang setelah diacak ulang.
                    </p>
                  </div>
                  <div>
                    <label class="mb-1 block text-xs font-medium">Brand</label>
                    <div class="flex flex-wrap gap-2">
                      <button
                        type="button"
                        class="rounded-lg border px-3 py-1.5 text-xs font-medium"
                        :class="brandMode === 'pool' ? 'border-primary bg-primary/10 text-primary' : 'border-default text-muted'"
                        @click="brandMode = 'pool'"
                      >
                        Dari pool
                      </button>
                      <button
                        type="button"
                        class="rounded-lg border px-3 py-1.5 text-xs font-medium"
                        :class="brandMode === 'custom' ? 'border-primary bg-primary/10 text-primary' : 'border-default text-muted'"
                        @click="brandMode = 'custom'"
                      >
                        Brand tertentu
                      </button>
                    </div>
                    <template v-if="brandMode === 'custom'">
                      <UInput
                        v-model="customBrand"
                        list="array-brand-suggestions"
                        placeholder="Nama brand untuk semua halaman"
                        class="mt-2 w-full"
                      />
                      <datalist id="array-brand-suggestions">
                        <option
                          v-for="name in brandPool"
                          :key="name"
                          :value="name"
                        />
                      </datalist>
                      <p
                        v-if="activeCustomBrand"
                        class="mt-1 text-xs text-muted"
                      >
                        Semua halaman di batch ini memakai brand {{ activeCustomBrand }}.
                      </p>
                      <p
                        v-else
                        class="mt-1 text-xs text-warning"
                      >
                        Kolom kosong, brand diambil dari pool seperti biasa.
                      </p>
                    </template>
                    <p
                      v-else
                      class="mt-1 text-xs text-muted"
                    >
                      Brand dibagi dari pool brand bersama, mengikuti urutan pool.
                    </p>
                  </div>
                  <div v-if="arrayPhrases.length">
                    <div class="mb-1 flex items-center justify-between">
                      <span class="text-xs font-medium">{{ arrayPhrases.length }} frasa · {{ selectedPhrases.size }} dipilih</span>
                      <span class="flex gap-2">
                        <button
                          type="button"
                          class="text-xs text-primary"
                          @click="selectAllPhrases"
                        >
                          Pilih semua
                        </button>
                        <button
                          type="button"
                          class="text-xs text-muted"
                          @click="selectNoPhrases"
                        >
                          Batalkan
                        </button>
                      </span>
                    </div>
                    <div class="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-default p-2">
                      <label
                        v-for="phrase in arrayPhrases"
                        :key="phrase"
                        class="flex cursor-pointer items-center gap-2 text-sm"
                      >
                        <UCheckbox
                          :model-value="selectedPhrases.has(phrase)"
                          @update:model-value="togglePhrase(phrase, Boolean($event))"
                        />
                        <span class="min-w-0 truncate">{{ phrase }}</span>
                      </label>
                    </div>
                  </div>
                  <p
                    v-else
                    class="text-sm text-muted"
                  >
                    Belum ada frasa. Tempel daftar keyword atau unggah array.txt.
                  </p>
                  <div v-if="arrayPreview.length">
                    <div class="mb-1 flex items-center justify-between">
                      <span class="text-xs font-medium">Preview spin ({{ arrayPreview.length }} halaman)</span>
                      <button
                        type="button"
                        class="text-xs text-primary"
                        @click="generateArrayPreview"
                      >
                        Spin ulang
                      </button>
                    </div>
                    <p class="mb-1 text-xs text-muted">
                      H1 mengikuti judul. Buat halaman memakai nilai di bawah ini.
                    </p>
                    <div class="max-h-64 overflow-y-auto rounded-lg border border-default">
                      <table class="w-full text-xs">
                        <thead>
                          <tr class="border-b border-default text-left text-muted">
                            <th class="px-2 py-1 font-medium">
                              Keyword
                            </th>
                            <th class="px-2 py-1 font-medium">
                              Judul
                            </th>
                            <th class="px-2 py-1 font-medium">
                              Brand
                            </th>
                            <th class="px-2 py-1 font-medium">
                              Tema
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr
                            v-for="row in arrayPreview"
                            :key="`${row.theme}:${row.phrase}`"
                            class="border-b border-default align-top last:border-b-0"
                          >
                            <td class="px-2 py-1">
                              {{ row.phrase }}
                            </td>
                            <td class="px-2 py-1">
                              {{ applyBrand(row.title, row.brand) }}
                            </td>
                            <td class="whitespace-nowrap px-2 py-1">
                              {{ row.brand }}
                            </td>
                            <td class="whitespace-nowrap px-2 py-1 text-muted">
                              {{ themeName(row.theme) }}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <UButton
                    icon="i-lucide-list-plus"
                    label="Buat halaman dari yang dipilih"
                    :disabled="!selectedPhrases.size"
                    block
                    @click="createPagesFromArray"
                  />
                </div>
              </UCard>

              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Pool copy (spintax)
                  </h3>
                  <p class="mt-0.5 text-xs text-muted">
                    Satu pool per tema, satu variasi per baris. Tiap halaman dari Array mengambil variasi berikutnya lalu di-spin {a|b|c} satu kali. Hasil spin dipakai sama untuk LP dan AMP.
                  </p>
                </template>
                <div class="space-y-3">
                  <div v-if="poolsReady">
                    <div
                      v-for="status in themePoolStatuses"
                      :key="status.slug"
                      class="mb-2 rounded-lg border border-default p-2"
                    >
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-medium">{{ status.name }}</span>
                        <span class="text-xs text-muted">{{ status.missing ? 'pool belum ada' : 'pool siap' }}</span>
                      </div>
                      <p class="mt-0.5 text-xs text-muted">
                        Judul {{ status.title }} · Meta description {{ status.meta }} · Deskripsi {{ status.description }}
                      </p>
                      <p
                        v-if="status.missing"
                        class="mt-0.5 text-xs text-warning"
                      >
                        Pool {{ status.name }} belum ada, halaman memakai default tema.
                      </p>
                      <p
                        v-if="status.wrapped"
                        class="mt-0.5 text-xs text-warning"
                      >
                        Pool {{ status.name }} habis, mengulang dari baris 1.
                      </p>
                    </div>
                    <p class="text-xs text-muted">
                      Brand (bersama): {{ brandPool.length }} variasi
                    </p>
                  </div>
                  <p
                    v-else
                    class="text-xs text-muted"
                  >
                    Memuat pool…
                  </p>
                  <p class="text-xs text-muted">
                    Satu indeks per tema menjaga judul, meta, dan deskripsi tetap satu set (baris N yang sama di ketiga file). Deskripsi hanya dipakai bila tema mendeklarasikan kolom description/deskripsi. Gambar diisi manual per halaman.
                  </p>
                  <p
                    v-if="poolNote"
                    class="text-xs text-warning"
                  >
                    {{ poolNote }}
                  </p>
                </div>
              </UCard>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
