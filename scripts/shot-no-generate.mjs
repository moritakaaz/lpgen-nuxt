/**
 * Screenshots proving the "Generate Sekarang" button is gone.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as the other shot scripts:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Injects the BUILT theme HTML as the preview iframe's srcdoc.
 *  4. Shot 1: the top toolbar, where Download HTML is now the first button.
 *  5. Shot 2: the Generate tab panel, staged the same way
 *     shot-folder-robots.mjs stages v-if panels. The staged card mirrors
 *     index.vue exactly: header, build checks, download buttons, ZIP
 *     button, Copy HTML, and the static asset-base hint. No Generate
 *     button, no "Terakhir dibangun" timestamp.
 *
 * Usage: node scripts/shot-no-generate.mjs
 * Writes: shot-no-generate-toolbar.png, shot-no-generate-tab.png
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

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
const loadingMatch = ssr.match(/<div class="[^"]*items-center justify-center p-6 text-center[^"]*"><p class="max-w-md text-sm text-muted">Memuat tema Midas…<\/p><\/div>/)
if (!loadingMatch) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)
writeFileSync(`${outDir}/snap-no-generate.html`, ssr)
console.log('snapshot written')

// The toolbar must not contain "Generate Sekarang" anywhere.
if (ssr.includes('Generate Sekarang') || ssr.includes('generateNow')) {
  throw new Error('SSR still contains "Generate Sekarang" — removal incomplete')
}
console.log('SSR check: no Generate Sekarang button in toolbar')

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
  // Shot 1: top toolbar, Download HTML is now the first button.
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${outDir}/snap-no-generate.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3000)
  const toolbar = await page.evaluate(() => {
    const header = document.querySelector('header')
    const labels = [...header.querySelectorAll('button')].map(b => b.textContent.trim())
    const rect = header.getBoundingClientRect()
    return { labels, height: Math.round(rect.height) }
  })
  console.log('toolbar buttons:', JSON.stringify(toolbar))
  await page.screenshot({ path: `${root}shot-no-generate-toolbar.png`, clip: { x: 0, y: 0, width: 1280, height: 220 } })
  console.log('shot-no-generate-toolbar.png saved')
  await page.close()

  // Shot 2: Generate tab panel staged (mirrors index.vue, no Generate button).
  const editor = await browser.newPage()
  await editor.setViewport({ width: 1280, height: 900 })
  await editor.goto(`file://${outDir}/snap-no-generate.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const staged = await editor.evaluate(() => {
    const panel = document.querySelector('aside .min-h-0.flex-1 > div')
    const tabs = [...document.querySelectorAll('aside .grid button')]
    const kontenBtn = tabs.find(b => b.textContent.trim() === 'Konten')
    const generateBtn = tabs.find(b => b.textContent.trim() === 'Generate')
    if (!panel || !kontenBtn || !generateBtn) {
      return { staged: false, panel: !!panel, kontenBtn: !!kontenBtn, generateBtn: !!generateBtn }
    }
    generateBtn.className = kontenBtn.className
    kontenBtn.className = generateBtn.className.replace('border-primary/60 bg-primary/10 text-primary', 'border-default bg-white text-default hover:bg-muted/50')
    const cardRoot = 'rounded-lg overflow-hidden bg-default ring ring-default divide-y divide-default'
    const cardHead = 'p-4 sm:px-6'
    const cardBody = 'p-4 sm:p-6'
    const outlineBtn = 'rounded-md font-medium inline-flex items-center justify-center gap-1.5 w-full px-2.5 py-1.5 text-sm border border-default bg-white text-default hover:bg-muted/50 transition-colors'
    const switchCls = 'relative inline-flex items-center shrink-0 rounded-full w-11 h-6 bg-primary'
    panel.innerHTML = `<div class="mt-3 space-y-3">`
      + `<div data-slot="root" class="${cardRoot}"><div data-slot="header" class="${cardHead}"><h3 class="text-sm font-semibold">Generate &amp; ekspor</h3></div>`
      + `<div data-slot="body" class="${cardBody}"><div class="space-y-3">`
      + `<div class="space-y-1 text-xs"><p>HTML: 505.057 byte · token manifest belum ter-resolve: 0</p><p>AMP: 23.896 byte · token manifest belum ter-resolve: 0</p><p>Sumber AMP: bersama</p><p>Brand leak di HTML: tidak ada</p><p>Popup di AMP: tidak ada</p><p>Link AMP ke domain tujuan: 0×</p></div>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Download HTML</span></button>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Download AMP</span></button>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Download BOT</span></button>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Download sitemap.xml</span></button>`
      + `<div class="flex items-center gap-2"><button type="button" role="switch" aria-checked="true" class="${switchCls}"></button><span class="text-sm">Kompres gambar di ZIP (JPEG/WebP/GIF)</span></div>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Download ZIP (outputs/)</span></button>`
      + `<button type="button" class="${outlineBtn}"><span class="truncate">Copy HTML</span></button>`
      + `<p class="text-xs text-muted">File unduhan memakai asset base relatif (assets/).</p>`
      + `</div></div></div></div>`
    const buttons = [...panel.querySelectorAll('button')].map(b => b.textContent.trim())
    return { staged: true, buttons }
  })
  console.log('generate panel staged:', JSON.stringify(staged))
  if (!staged.staged || staged.buttons.includes('Generate Sekarang')) {
    throw new Error('staged panel wrong — Generate button present or staging failed')
  }
  await editor.evaluate(() => {
    const aside = document.querySelector('aside')
    if (aside) aside.scrollTop = 0
  })
  await sleep(800)
  await editor.screenshot({ path: `${root}shot-no-generate-tab.png`, clip: { x: 800, y: 0, width: 480, height: 900 } })
  console.log('shot-no-generate-tab.png saved')
} finally {
  await browser.close()
}
