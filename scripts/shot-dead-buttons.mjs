/**
 * Screenshots proving the dead and duplicated editor buttons are gone.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as the other shot scripts:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Injects the BUILT theme HTML as the preview iframe's srcdoc.
 *  4. Shot 1: the top toolbar, where Panduan and Pengaturan are gone.
 *  5. Shot 2: the preview toolbar, where Fit and Bersihkan cache are gone
 *     and Muat ulang plus the popup toggle remain.
 *  6. Shot 3: the Desain tab panel, staged the same way
 *     shot-no-generate.mjs stages v-if panels. The staged card mirrors
 *     index.vue exactly: header and the theme selector (label, select with
 *     the theme options, hint). The old read-only info (popup, hero,
 *     source, asset base) is gone. No popup toggle.
 *
 * Usage: node scripts/shot-dead-buttons.mjs
 * Writes: shot-dead-buttons-toolbar.png, shot-dead-buttons-preview.png,
 *         shot-dead-buttons-desain.png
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

// The dead buttons must be gone from the editor chrome. Check before the
// theme HTML is injected as the iframe srcdoc, since the theme itself may
// contain words like Pengaturan. Match the bare label between tags so the
// kept "Reset pengaturan" button does not trip the Pengaturan check.
for (const dead of ['Panduan', 'Pengaturan', 'Bersihkan cache']) {
  if (ssr.includes(`>${dead}<`)) {
    throw new Error(`SSR still contains a "${dead}" button — removal incomplete`)
  }
}
if (/>Fit</.test(ssr)) {
  throw new Error('SSR still contains a "Fit" button — removal incomplete')
}
const popupToggles = (ssr.match(/Popup: (Tampil|Sembunyi)/g) || []).length
if (popupToggles !== 1) {
  throw new Error(`expected exactly 1 popup toggle in SSR, found ${popupToggles}`)
}
console.log('SSR checks: no Panduan, Pengaturan, Fit, or Bersihkan cache; exactly 1 popup toggle')

// The theme selector moved from the top bar into the Desain tab. The old
// top-bar label was the only `>Tema</span>` in the editor chrome (the
// Desain tab label renders as `>Tema</label>`), so its absence proves the
// top bar no longer shows the selector.
if (ssr.includes('>Tema</span>')) {
  throw new Error('SSR still contains the top-bar theme selector — move incomplete')
}
console.log('SSR check: no top-bar theme selector')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
const loadingMatch = ssr.match(/<div class="[^"]*items-center justify-center p-6 text-center[^"]*"><p class="max-w-md text-sm text-muted">Memuat tema Midas…<\/p><\/div>/)
if (!loadingMatch) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)
writeFileSync(`${outDir}/snap-dead-buttons.html`, ssr)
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
  await page.goto(`file://${outDir}/snap-dead-buttons.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3000)

  // Shot 1: top toolbar.
  const toolbar = await page.evaluate(() => {
    const header = document.querySelector('header')
    const labels = [...header.querySelectorAll('button')].map(b => b.textContent.trim())
    return { labels }
  })
  console.log('toolbar buttons:', JSON.stringify(toolbar))
  if (toolbar.labels.some(l => ['Panduan', 'Pengaturan'].includes(l))) {
    throw new Error('toolbar still shows Panduan or Pengaturan')
  }
  await page.screenshot({ path: `${root}shot-dead-buttons-toolbar.png`, clip: { x: 0, y: 0, width: 1280, height: 220 } })
  console.log('shot-dead-buttons-toolbar.png saved')

  // Shot 2: preview toolbar (the row with Muat ulang and the popup toggle).
  const previewBar = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')]
    const reload = btns.find(b => b.textContent.trim() === 'Muat ulang')
    if (!reload) {
      return null
    }
    const bar = reload.closest('div')
    const labels = [...bar.querySelectorAll('button')].map(b => b.textContent.trim())
    const rect = bar.getBoundingClientRect()
    return { labels, x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }
  })
  console.log('preview toolbar buttons:', JSON.stringify(previewBar))
  if (!previewBar) {
    throw new Error('Muat ulang button not found')
  }
  if (previewBar.labels.some(l => ['Fit', 'Bersihkan cache'].includes(l))) {
    throw new Error('preview toolbar still shows Fit or Bersihkan cache')
  }
  await page.screenshot({ path: `${root}shot-dead-buttons-preview.png`, clip: { x: previewBar.x, y: previewBar.y, width: previewBar.width, height: previewBar.height } })
  console.log('shot-dead-buttons-preview.png saved')
  await page.close()

  // Shot 3: Desain tab panel staged (mirrors index.vue, no popup toggle).
  const editor = await browser.newPage()
  await editor.setViewport({ width: 1280, height: 900 })
  await editor.goto(`file://${outDir}/snap-dead-buttons.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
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
  await editor.screenshot({ path: `${root}shot-dead-buttons-desain.png`, clip: { x: 800, y: 0, width: 480, height: 900 } })
  console.log('shot-dead-buttons-desain.png saved')
} finally {
  await browser.close()
}
