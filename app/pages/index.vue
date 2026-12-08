<script setup lang="ts">
import type { TabsItem } from '@nuxt/ui'
import { fetchThemeContent, loadThemes, type LoadedTheme } from '~/utils/themeLoader'
import {
  buildTheme,
  canonicalUrlFor,
  defaultPageState,
  findUnresolvedManifestTokens,
  resolveImageValue,
  type BuildSettings,
  type PageState,
  type ThemeField
} from '~/utils/buildTheme'

// ---------------------------------------------------------------------------
// Theme loading (generic: every themes/<slug>/ folder with a manifest is a
// theme; no per-theme code anywhere in this file).
// ---------------------------------------------------------------------------
const themes = loadThemes()
const themeItems = themes.map(theme => ({ label: theme.manifest.name, value: theme.manifest.slug }))
const activeThemeSlug = ref(themes[0]?.manifest.slug ?? '')
const activeTheme = computed<LoadedTheme | undefined>(
  () => themes.find(theme => theme.manifest.slug === activeThemeSlug.value) ?? themes[0]
)

// ---------------------------------------------------------------------------
// Settings (top bar) + page state (from the active manifest's defaults).
// Default preview values: brand "Brand Kamu", domain dasar
// https://brandkamu.id, domain tujuan https://tujuan.example, slug toto-4d.
// ---------------------------------------------------------------------------
const domainBase = ref('https://brandkamu.id')
const domainTarget = ref('https://tujuan.example')
const slug = ref('toto-4d')
const pageState = ref<PageState>({})
const reviewsDrafts = reactive<Record<string, string>>({})
const reviewsError = ref('')

function initPageState(keepBrand?: string) {
  const manifest = activeTheme.value?.manifest
  if (!manifest) {
    return
  }
  const defaults = defaultPageState(manifest)
  pageState.value = defaults
  // Demo default per spec: the preview starts as "Brand Kamu", even though
  // the manifest's own brand default is BAJAWATOTO. Switching themes keeps
  // the brand the user already typed (keepBrand).
  pageState.value.brand = keepBrand ?? 'Brand Kamu'
  for (const field of manifest.fields) {
    if (field.type === 'reviews') {
      reviewsDrafts[field.key] = JSON.stringify(pageState.value[field.key] ?? [], null, 2)
    }
  }
  reviewsError.value = ''
}

initPageState()

// Theme documents are fetched at runtime from /themes/<slug>/ (see
// themeLoader.ts). `themeLoading` is true until the first fetch resolves.
const templateHtml = ref('')
const ampHtml = ref<string | null>(null)
const themeLoading = ref(true)

async function loadThemeContent() {
  const slug = activeTheme.value?.manifest.slug
  if (!slug) {
    return
  }
  themeLoading.value = true
  templateHtml.value = ''
  ampHtml.value = null
  try {
    const content = await fetchThemeContent(slug)
    // Ignore a stale response if the user switched themes mid-fetch.
    if (activeTheme.value?.manifest.slug !== slug) {
      return
    }
    templateHtml.value = content.templateHtml
    ampHtml.value = content.ampHtml
  } finally {
    themeLoading.value = false
  }
}

onMounted(loadThemeContent)

watch(activeThemeSlug, () => {
  initPageState(typeof pageState.value.brand === 'string' ? pageState.value.brand : undefined)
  loadThemeContent()
})

// ---------------------------------------------------------------------------
// Build (generic builder; preview resolves assets to the served public
// path, downloads resolve them to a relative `assets/` folder).
// ---------------------------------------------------------------------------
const previewAssetBase = computed(
  () => `/themes/${activeTheme.value?.manifest.slug ?? ''}/assets/`
)
const buildSettings = computed<BuildSettings>(() => ({
  domainDasar: domainBase.value,
  domainTujuan: domainTarget.value,
  slug: slug.value,
  assetBase: previewAssetBase.value
}))
const downloadSettings = computed<BuildSettings>(() => ({
  ...buildSettings.value,
  assetBase: 'assets/'
}))

const builtHtml = computed(() => {
  const theme = activeTheme.value
  return theme && templateHtml.value ? buildTheme(templateHtml.value, theme.manifest, pageState.value, buildSettings.value) : ''
})
const builtAmp = computed(() => {
  const theme = activeTheme.value
  return theme && ampHtml.value ? buildTheme(ampHtml.value, theme.manifest, pageState.value, buildSettings.value) : ''
})
const builtHtmlDownload = computed(() => {
  const theme = activeTheme.value
  return theme && templateHtml.value ? buildTheme(templateHtml.value, theme.manifest, pageState.value, downloadSettings.value) : ''
})
const builtAmpDownload = computed(() => {
  const theme = activeTheme.value
  return theme && ampHtml.value ? buildTheme(ampHtml.value, theme.manifest, pageState.value, downloadSettings.value) : ''
})

const previewUrl = computed(() => canonicalUrlFor(buildSettings.value))

// ---------------------------------------------------------------------------
// Manifest-driven field groups. Grouping is by field TYPE plus the four
// standard LPGen SEO keys (title / meta_description / canonical / amphtml)
// — no theme-specific field names are referenced anywhere.
// ---------------------------------------------------------------------------
const SEO_KEYS = ['title', 'meta_description', 'canonical', 'amphtml', 'gtag_id']
const manifestFields = computed<ThemeField[]>(() => activeTheme.value?.manifest.fields ?? [])
const kontenFields = computed(() => manifestFields.value.filter(
  field => field.type !== 'image' && field.key !== 'asset_base' && !SEO_KEYS.includes(field.key)
))
const gambarFields = computed(() => manifestFields.value.filter(field => field.type === 'image'))
const seoFields = computed(() => manifestFields.value.filter(field => SEO_KEYS.includes(field.key)))
const assetBaseField = computed(() => manifestFields.value.find(field => field.key === 'asset_base'))

function fieldString(field: ThemeField): string {
  if (field.type === 'reviews') {
    return reviewsDrafts[field.key] ?? ''
  }
  const value = pageState.value[field.key]
  return typeof value === 'string' ? value : (value === undefined || value === null ? '' : String(value))
}

function setField(field: ThemeField, value: string) {
  pageState.value[field.key] = value
}

function onReviewsInput(field: ThemeField, value: string) {
  reviewsDrafts[field.key] = value
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) {
      throw new Error('harus array')
    }
    pageState.value[field.key] = parsed
    reviewsError.value = ''
  } catch {
    reviewsError.value = `JSON ${field.label} tidak valid — perubahan belum diterapkan.`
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
watch([builtHtml, builtAmp, view], () => {
  clearTimeout(previewTimer)
  previewTimer = setTimeout(() => {
    previewHtml.value = view.value === 'amp' ? builtAmp.value : builtHtml.value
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
const generatedAt = ref('')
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

function generateNow() {
  generatedAt.value = new Date().toLocaleTimeString('id-ID')
  reloadPreview()
}

function downloadFile(name: string, content: string) {
  const blob = new Blob([content], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function downloadHtml() {
  downloadFile(`${slug.value || 'page'}.html`, builtHtmlDownload.value)
}

function downloadAmp() {
  downloadFile(`${slug.value || 'page'}-amp.html`, builtAmpDownload.value)
}

async function copyHtml() {
  try {
    await navigator.clipboard.writeText(builtHtml.value)
    copiedAt.value = new Date().toLocaleTimeString('id-ID')
  } catch {
    copiedAt.value = 'gagal'
  }
}

// ---------------------------------------------------------------------------
// Left sidebar: pages (kept from the layout prototype).
// ---------------------------------------------------------------------------
const pages = [
  { slug: '/toto-4d/', brand: 'Brand Kamu' },
  { slug: '/data-macau/', brand: 'Brand Kamu' },
  { slug: '/link-alternatif/', brand: 'Brand Kamu' }
]
const activePage = ref(0)
const csvImport = ref('slug,brand,judul,meta,deskripsi,tombol,url')
const sitemapImport = ref('<urlset>...\n<loc>https://contoh.id/halaman</loc>\n</urlset>')

function selectPage(index: number) {
  activePage.value = index
  const page = pages[index]
  if (!page) {
    return
  }
  slug.value = page.slug.replace(/^\/|\/$/g, '')
  pageState.value.brand = page.brand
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
          <span class="whitespace-nowrap text-xs text-muted">Tema</span>
          <USelect
            v-model="activeThemeSlug"
            :items="themeItems"
            class="w-40"
          />
        </label>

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

        <span
          v-if="generatedAt"
          class="text-xs text-muted"
        >Dibangun {{ generatedAt }}</span>

        <div class="ms-auto flex flex-wrap items-center gap-2">
          <UButton
            icon="i-lucide-zap"
            label="Generate Sekarang"
            @click="generateNow"
          />
          <UButton
            icon="i-lucide-download"
            label="Download HTML"
            color="neutral"
            variant="outline"
            @click="downloadHtml"
          />
          <UButton
            icon="i-lucide-zap"
            label="Download AMP"
            color="neutral"
            variant="outline"
            @click="downloadAmp"
          />
          <UButton
            icon="i-lucide-copy"
            label="Copy HTML"
            color="neutral"
            variant="outline"
            @click="copyHtml"
          />
          <UButton
            icon="i-lucide-book-open"
            label="Panduan"
            color="neutral"
            variant="ghost"
          />
          <UButton
            icon="i-lucide-settings"
            label="Pengaturan"
            color="neutral"
            variant="ghost"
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
            <button
              v-for="(page, i) in pages"
              :key="page.slug"
              type="button"
              class="w-full rounded-md border px-3 py-2 text-left transition-colors"
              :class="activePage === i
                ? 'border-primary/60 bg-primary/10'
                : 'border-default bg-white hover:bg-muted/50'"
              @click="selectPage(i)"
            >
              <span class="block text-sm font-semibold">{{ page.slug }}</span>
              <span class="block text-xs text-muted">{{ page.brand }}</span>
            </button>
          </div>

          <UButton
            icon="i-lucide-plus"
            label="Tambah halaman"
            color="primary"
            variant="soft"
            block
            class="mt-3"
          />
          <div class="mt-2 space-y-1.5">
            <UButton
              icon="i-lucide-rotate-ccw"
              label="Reset draf"
              color="neutral"
              variant="ghost"
              block
            />
            <UButton
              icon="i-lucide-settings-2"
              label="Reset pengaturan"
              color="neutral"
              variant="ghost"
              block
            />
            <UButton
              icon="i-lucide-archive-restore"
              label="Pulihkan cadangan"
              color="neutral"
              variant="ghost"
              block
            />
          </div>
        </div>

        <div class="rounded-lg border border-default bg-white p-3">
          <h2 class="text-sm font-semibold">
            Impor CSV
          </h2>
          <p class="mt-1 text-xs text-muted">
            Header: slug, brand, judul, meta, deskripsi, tombol, url. Baris impor ditambahkan sebagai halaman baru.
          </p>
          <UTextarea
            v-model="csvImport"
            :rows="3"
            class="mt-2 w-full"
          />
          <UButton
            icon="i-lucide-upload"
            label="Impor CSV"
            color="primary"
            variant="soft"
            block
            class="mt-2"
          />
        </div>

        <div class="rounded-lg border border-default bg-white p-3">
          <h2 class="text-sm font-semibold">
            Ekspor CSV
          </h2>
          <p class="mt-1 text-xs text-muted">
            Ekspor mengunduh data halaman saat ini sebagai 4 file CSV.
          </p>
          <UButton
            icon="i-lucide-download"
            label="Ekspor Samples"
            color="neutral"
            variant="outline"
            block
            class="mt-2"
          />
        </div>

        <div class="rounded-lg border border-default bg-white p-3">
          <h2 class="text-sm font-semibold">
            Impor Sitemap
          </h2>
          <p class="mt-1 text-xs text-muted">
            Tempel isi sitemap.xml atau ambil dari URL. Setiap loc menjadi draf halaman baru dengan slug dari path terakhir.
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
          />
          <UInput
            model-value="https://contoh.id/sitemap.xml"
            placeholder="https://contoh.id/sitemap.xml"
            class="mt-2 w-full"
          />
        </div>
      </aside>

      <!-- ========== Center: preview ========== -->
      <main class="min-w-0 flex-1 space-y-3 lg:min-h-0 lg:overflow-y-auto">
        <div class="flex flex-wrap items-center gap-2">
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

          <UButton
            icon="i-lucide-maximize"
            label="Fit"
            color="neutral"
            variant="outline"
          />
          <UButton
            icon="i-lucide-refresh-cw"
            label="Muat ulang"
            color="neutral"
            variant="outline"
            @click="reloadPreview"
          />
          <UButton
            icon="i-lucide-eraser"
            label="Bersihkan cache"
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
          class="overflow-hidden rounded-xl border border-default bg-white shadow-sm"
          :class="device === 'mobile' ? 'mx-auto w-[390px] max-w-full' : 'w-full'"
        >
          <iframe
            v-if="view !== 'bot' && templateHtml"
            :key="`${view}-${previewKey}`"
            ref="previewFrame"
            title="Pratinjau tema"
            :srcdoc="previewHtml"
            class="block h-[720px] w-full border-0 bg-white"
            @load="onPreviewLoad"
          />
          <div
            v-else-if="view !== 'bot'"
            class="flex h-[720px] items-center justify-center p-6 text-center"
          >
            <p class="max-w-md text-sm text-muted">
              {{ themeLoading ? 'Memuat tema Midas…' : 'Template tema belum termuat.' }}
            </p>
          </div>
          <div
            v-else
            class="flex h-[720px] items-center justify-center p-6 text-center"
          >
            <p class="max-w-md text-sm text-muted">
              Tema {{ activeTheme?.manifest.name ?? '' }} belum membawa template BOT
              (tidak ada <code>bot.html</code> di folder tema), jadi tab BOT belum
              menampilkan pratinjau. HTML dan AMP sudah bisa dibangun dan diunduh.
            </p>
          </div>
        </div>

        <p class="text-xs text-muted">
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
          <div v-if="activePanel === 'konten'">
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
                      v-else-if="field.type === 'reviews'"
                      :model-value="fieldString(field)"
                      :rows="8"
                      class="w-full font-mono text-xs"
                      @update:model-value="onReviewsInput(field, String($event ?? ''))"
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
                    v-if="reviewsError"
                    class="text-xs text-error"
                  >
                    {{ reviewsError }}
                  </p>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="activePanel === 'desain'">
            <div class="mt-3 space-y-3">
              <UCard>
                <template #header>
                  <h3 class="text-sm font-semibold">
                    Desain — {{ activeTheme?.manifest.name ?? '' }}
                  </h3>
                </template>
                <div class="space-y-3 text-sm">
                  <p><span class="text-muted">Popup:</span> {{ activeTheme?.manifest.popup?.type ?? '-' }} (id: {{ activeTheme?.manifest.popup?.id ?? '-' }}, tampil {{ activeTheme?.manifest.popup?.show_delay_ms ?? '-' }} ms setelah muat)</p>
                  <p><span class="text-muted">Hero:</span> {{ activeTheme?.manifest.hero?.default ?? '-' }}</p>
                  <p><span class="text-muted">Sumber tema:</span> {{ activeTheme?.manifest.source ?? '-' }}</p>
                  <div v-if="assetBaseField">
                    <label class="mb-1 block text-xs font-medium">{{ assetBaseField.label }}</label>
                    <UInput
                      :model-value="previewAssetBase"
                      class="w-full"
                      disabled
                    />
                    <p class="mt-1 text-xs text-muted">
                      {{ assetBaseField.hint ?? '' }}
                    </p>
                  </div>
                  <UButton
                    :icon="popupVisible ? 'i-lucide-eye' : 'i-lucide-eye-off'"
                    :label="popupVisible ? 'Popup: Tampil' : 'Popup: Sembunyi'"
                    color="neutral"
                    variant="outline"
                    @click="togglePopup"
                  />
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="activePanel === 'gambar'">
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

          <div v-if="activePanel === 'seo'">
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

          <div v-if="activePanel === 'generate'">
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
                    <p>Brand leak di HTML: {{ buildChecks.leakHits.length ? buildChecks.leakHits.join(', ') : 'tidak ada' }}</p>
                    <p>Popup di AMP: {{ buildChecks.ampHasPopup ? 'ADA (tidak boleh)' : 'tidak ada' }}</p>
                    <p>Link AMP ke domain tujuan: {{ buildChecks.ampOutboundToTujuan }}×</p>
                  </div>
                  <UButton
                    icon="i-lucide-zap"
                    label="Generate Sekarang"
                    block
                    @click="generateNow"
                  />
                  <UButton
                    icon="i-lucide-download"
                    label="Download HTML"
                    color="neutral"
                    variant="outline"
                    block
                    @click="downloadHtml"
                  />
                  <UButton
                    icon="i-lucide-zap"
                    label="Download AMP"
                    color="neutral"
                    variant="outline"
                    block
                    @click="downloadAmp"
                  />
                  <UButton
                    icon="i-lucide-copy"
                    label="Copy HTML"
                    color="neutral"
                    variant="outline"
                    block
                    @click="copyHtml"
                  />
                  <p
                    v-if="generatedAt"
                    class="text-xs text-muted"
                  >
                    Terakhir dibangun {{ generatedAt }}. File unduhan memakai asset base relatif (assets/).
                  </p>
                </div>
              </UCard>
            </div>
          </div>

          <div v-if="activePanel === 'array'">
            <p class="mt-3 text-sm text-muted">
              Array keyword (sebar keyword dari array.txt) akan ada di sini.
            </p>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
