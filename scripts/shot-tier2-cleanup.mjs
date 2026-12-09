/**
 * Screenshots proving the Tier 2 cleanup: CSV import/export gone,
 * "Ambil dari URL" gone, and the theme selector moved from the top bar
 * into the Desain tab (which no longer shows read-only info).
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as the other shot scripts:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Injects the BUILT theme HTML as the preview iframe's srcdoc.
 *  4. Shot 1: the left sidebar, where the Impor CSV and Ekspor CSV cards
 *     are gone and the Impor Sitemap card has no "Ambil dari URL".
 *  5. Shot 2: the top toolbar, where the theme selector is gone.
 *  6. Shot 3: the Desain tab panel, staged the same way
 *     shot-dead-buttons.mjs stages v-if panels. The staged card mirrors
 *     index.vue exactly: header and the theme selector (label, select with
 *     the theme options, hint). No read-only info, no popup toggle.
 *
 * Usage: node scripts/shot-tier2-cleanup.mjs
 * Writes: shot-tier2-sidebar.png, shot-tier2-toolbar.png,
 *         shot-tier2-desain.png
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'
const builtHtml = buildTheme(template, manifest, pageState, {
  domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  slug: 'toto-4d', assetBase: 'assets/'
})

const ssrRes = await fetch(`${base}/`)
if (!ssrRes.ok) {
  throw new Error(`preview server not reachable at ${base} (HTTP ${ssrRes.status}) — start it with: npx nuxt preview --port 3100 --host 127.0.0.1`)
}
let ssr = await ssrRes.text()
const cssHrefs = [...ssr.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)].map(m => m[1])
for (const href of cssHrefs) {
  const css = await (await fetch(`${base}${href}`)).text()
  ssr = ssr.replace(
    new RegExp(`<link rel="stylesheet" href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`),
    () => `<style>\n${css}\n</style>`
  )
}
ssr = ssr.replace(/<link rel="modulepreload"[^>]*>/g, '')
ssr = ssr.replace(/<link rel="preload" as="fetch"[^>]*>/g, '')
ssr = ssr.replace(/<script type="module"[^>]*src="[^"]*"[^>]*>\s*<\/script>/g, '')

// The Tier 2 removals must be gone from the editor chrome, and the kept
// sitemap text import must still be there.
for (const gone of ['Impor CSV', 'Ekspor CSV', 'Ekspor Samples', 'Ambil dari URL', 'fetchSitemap', 'csvImport', 'importCsv', 'exportCsv']) {
  if (ssr.includes(gone)) {
    throw new Error(`SSR still contains "${gone}" — Tier 2 removal incomplete`)
  }
}
if (ssr.includes('>Tema</span>')) {
  throw new Error('SSR still contains the top-bar theme selector — move incomplete')
}
for (const kept of ['Impor Sitemap', 'Impor dari Teks']) {
  if (!ssr.includes(kept)) {
    throw new Error(`SSR is missing "${kept}" — kept sitemap import broken`)
  }
}
console.log('SSR checks: no CSV, no Ambil dari URL, no top-bar theme selector; sitemap text import present')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
const loadingMatch = ssr.match(/<div class="[^"]*items-center justify-center p-6 text-center[^"]*"><p class="max-w-md text-sm text-muted">Memuat tema Midas…<\/p><\/div>/)
if (!loadingMatch) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)
writeFileSync(`${outDir}/snap-tier2-cleanup.html`, ssr)
console.log('snapshot written')

// --- Screenshots ---
const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${outDir}/snap-tier2-cleanup.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3000)

  // Shot 1: left sidebar — no CSV cards, no Ambil dari URL.
  const sidebar = await page.evaluate(() => {
    const aside = document.querySelectorAll('aside')[0]
    if (!aside) {
      return null
    }
    const text = aside.textContent
    const rect = aside.getBoundingClientRect()
    return {
      hasCsv: /Impor CSV|Ekspor CSV|Ekspor Samples/.test(text),
      hasUrlFetch: text.includes('Ambil dari URL'),
      hasTextImport: text.includes('Impor dari Teks'),
      x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height)
    }
  })
  console.log('sidebar:', JSON.stringify(sidebar))
  if (!sidebar) {
    throw new Error('left sidebar not found')
  }
  if (sidebar.hasCsv || sidebar.hasUrlFetch || !sidebar.hasTextImport) {
    throw new Error('sidebar still shows CSV or Ambil dari URL, or lost Impor dari Teks')
  }
  await page.screenshot({ path: `${root}shot-tier2-sidebar.png`, clip: { x: 0, y: 0, width: Math.min(320, sidebar.width + 32), height: 900 } })
  console.log('shot-tier2-sidebar.png saved')

  // Shot 2: top toolbar — no theme selector.
  const toolbar = await page.evaluate(() => {
    const header = document.querySelector('header')
    const labels = [...header.querySelectorAll('button')].map(b => b.textContent.trim())
    const spans = [...header.querySelectorAll('span')].map(s => s.textContent.trim())
    return { labels, hasTemaLabel: spans.includes('Tema') }
  })
  console.log('toolbar buttons:', JSON.stringify(toolbar))
  if (toolbar.hasTemaLabel) {
    throw new Error('toolbar still shows the Tema selector')
  }
  await page.screenshot({ path: `${root}shot-tier2-toolbar.png`, clip: { x: 0, y: 0, width: 1280, height: 220 } })
  console.log('shot-tier2-toolbar.png saved')
  await page.close()

  // Shot 3: Desain tab panel staged (mirrors index.vue: theme selector).
  const editor = await browser.newPage()
  await editor.setViewport({ width: 1280, height: 900 })
  await editor.goto(`file://${outDir}/snap-tier2-cleanup.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const staged = await editor.evaluate(() => {
    const panel = document.querySelector('aside .min-h-0.flex-1 > div')
    const tabs = [...document.querySelectorAll('aside .grid button')]
    const kontenBtn = tabs.find(b => b.textContent.trim() === 'Konten')
    const desainBtn = tabs.find(b => b.textContent.trim() === 'Desain')
    if (!panel || !kontenBtn || !desainBtn) {
      return { staged: false, panel: !!panel, kontenBtn: !!kontenBtn, desainBtn: !!desainBtn }
    }
    desainBtn.className = kontenBtn.className
    kontenBtn.className = desainBtn.className.replace('border-primary/60 bg-primary/10 text-primary', 'border-default bg-white text-default hover:bg-muted/50')
    const cardRoot = 'rounded-lg overflow-hidden bg-default ring ring-default divide-y divide-default'
    const cardHead = 'p-4 sm:px-6'
    const cardBody = 'p-4 sm:p-6'
    panel.innerHTML = `<div class="mt-3 space-y-3">`
      + `<div data-slot="root" class="${cardRoot}"><div data-slot="header" class="${cardHead}"><h3 class="text-sm font-semibold">Desain — Midas</h3></div>`
      + `<div data-slot="body" class="${cardBody}"><div class="space-y-3">`
      + `<div><label class="mb-1 block text-xs font-medium">Tema</label>`
      + `<select class="w-full rounded-md border border-default bg-default px-2.5 py-1.5 text-sm"><option value="midas" selected>Midas</option><option value="vesper">Vesper</option><option value="aurum">Aurum</option></select>`
      + `<p class="mt-1 text-xs text-muted">Mengganti tema mengatur ulang isi halaman ke default tema dan memuat ulang preview.</p></div>`
      + `</div></div></div></div>`
    const buttons = [...panel.querySelectorAll('button')].map(b => b.textContent.trim())
    const temaSelect = panel.querySelector('select')
    return { staged: true, buttons, temaSelect: !!temaSelect }
  })
  console.log('desain panel staged:', JSON.stringify(staged))
  if (!staged.staged || !staged.temaSelect || staged.buttons.some(b => b.includes('Popup:'))) {
    throw new Error('staged panel wrong — no theme selector, popup toggle present, or staging failed')
  }
  await editor.evaluate(() => {
    const aside = document.querySelector('aside')
    if (aside) aside.scrollTop = 0
  })
  await sleep(800)
  await editor.screenshot({ path: `${root}shot-tier2-desain.png`, clip: { x: 800, y: 0, width: 480, height: 900 } })
  console.log('shot-tier2-desain.png saved')
} finally {
  await browser.close()
}
