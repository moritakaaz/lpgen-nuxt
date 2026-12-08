/**
 * Screenshots for the custom folder (Feature 4) and robots.txt (Feature 5).
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as the other shot scripts:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Builds the foldered page with the real builder and injects it as the
 *     preview iframe's srcdoc, and writes the same page to
 *     .verify/foldered/promo/order/index.html (assets symlinked) to show
 *     the foldered placement renders standalone with depth-correct assets.
 *  4. Stages the Folder input value (promo), the direct URL line and the
 *     sidebar path in the snapshot, since those are client-computed values
 *     the SSR cannot show. The values match what the verify script checks.
 *  5. Stages the Generate tab panel with the robots.txt card. The panel is
 *     v-if gated on the active tab, so SSR never renders it. The staged
 *     card reuses the real UCard, UTextarea and UButton classes taken from
 *     this same SSR snapshot, and the exact card text from index.vue.
 *
 * Usage: node scripts/shot-folder-robots.mjs
 * Writes: shot-foldered-page.png, shot-robots-card.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`
const folderDir = `${outDir}/foldered`

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'

// --- Foldered page built with the real builder ---
const folderedPreview = buildTheme(template, manifest, pageState, {
  domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  slug: 'promo/toto-4d', assetBase: 'assets/'
})
const folderedStandalone = buildTheme(template, manifest, pageState, {
  domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  slug: 'promo/order', assetBase: '../../assets/'
})
mkdirSync(`${folderDir}/promo/order`, { recursive: true })
writeFileSync(`${folderDir}/promo/order/index.html`, folderedStandalone)
for (const [link, target] of [[`${outDir}/assets`, `${root}themes/midas/assets`], [`${folderDir}/assets`, `${root}themes/midas/assets`]]) {
  if (!existsSync(link)) symlinkSync(target, link, 'dir')
}

// --- SSR snapshot ---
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
const iframe = `<iframe srcdoc="${escapeAttr(folderedPreview)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)

// Stage the folder in the editor: Folder input value, direct URL line, sidebar path.
ssr = ssr.replace('<input type="text" value placeholder="promo"', '<input type="text" value="promo" placeholder="promo"')
ssr = ssr.replace('URL langsung: https://brandkamu.id/toto-4d/', 'URL langsung: https://brandkamu.id/promo/toto-4d/')
ssr = ssr.replace('<input type="text" value="https://brandkamu.id/toto-4d/"', '<input type="text" value="https://brandkamu.id/promo/toto-4d/"')
ssr = ssr.replace('>/toto-4d/<', '>/promo/toto-4d/<')
ssr = ssr.replace('aria-label="Hapus halaman toto-4d"', 'aria-label="Hapus halaman toto-4d"')
writeFileSync(`${outDir}/snap-folder-robots.html`, ssr)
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
  // Shot 1: the foldered page rendered standalone.
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${folderDir}/promo/order/index.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(4000)
  const state = await page.evaluate(() => {
    const canon = document.querySelector('link[rel="canonical"]')?.href ?? null
    const hero = document.querySelector('.lp-hero-card img, img')
    return { canonical: canon, heroSrc: hero?.getAttribute('src') ?? null }
  })
  console.log('foldered page state:', JSON.stringify(state))
  // Hide the theme popup so the page underneath is visible. It auto-shows
  // on a 1.2 s timer and would cover the whole shot.
  await page.evaluate(() => {
    document.getElementById('gacorPopup')?.remove()
    document.querySelector('.lp-popup, #popupOverlay')?.remove()
  })
  await page.evaluate(() => {
    const hero = document.querySelector('.lp-hero-card')
    if (hero) hero.scrollIntoView({ block: 'start' })
  })
  await sleep(800)
  await page.screenshot({ path: `${root}shot-foldered-page.png` })
  console.log('shot-foldered-page.png saved')
  await page.close()

  // Shot 2: the editor snapshot with the Generate panel staged.
  const editor = await browser.newPage()
  await editor.setViewport({ width: 1280, height: 900 })
  await editor.goto(`file://${outDir}/snap-folder-robots.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const staged = await editor.evaluate(() => {
    const panel = document.querySelector('aside .min-h-0.flex-1 > div')
    const tabs = [...document.querySelectorAll('aside .grid button')]
    const kontenBtn = tabs.find(b => b.textContent.trim() === 'Konten')
    const generateBtn = tabs.find(b => b.textContent.trim() === 'Generate')
    if (!panel || !kontenBtn || !generateBtn) {
      return { staged: false, panel: !!panel, kontenBtn: !!kontenBtn, generateBtn: !!generateBtn }
    }
    // The Generate tab takes the active classes Konten had.
    generateBtn.className = kontenBtn.className
    kontenBtn.className = generateBtn.className.replace('border-primary/60 bg-primary/10 text-primary', 'border-default bg-white text-default hover:bg-muted/50')
    const cardRoot = 'rounded-lg overflow-hidden bg-default ring ring-default divide-y divide-default'
    const cardHead = 'p-4 sm:px-6'
    const cardBody = 'p-4 sm:p-6'
    const textareaCls = 'w-full font-mono text-xs rounded-md border-0 appearance-none placeholder:text-dimmed disabled:cursor-not-allowed disabled:opacity-75 transition-colors px-2.5 py-1.5 text-base/5 gap-1.5 text-highlighted bg-default ring ring-inset ring-accented outline-primary/25 focus-visible:outline-3 focus-visible:ring-primary md:text-sm'
    const copyBtnCls = 'rounded-md font-medium inline-flex items-center justify-center gap-1.5 w-full px-2.5 py-1.5 text-sm border border-default bg-white text-default hover:bg-muted/50 transition-colors'
    const robots = 'User-agent: *\nAllow: /\n\nSitemap: https://brandkamu.id/sitemap.xml\n'
    panel.innerHTML = `<div class="mt-3 space-y-3">`
      + `<div data-slot="root" class="${cardRoot}"><div data-slot="header" class="${cardHead}"><h3 class="text-sm font-semibold">Generate &amp; ekspor</h3><p class="mt-0.5 text-xs text-muted">Unduh HTML, AMP, BOT, sitemap, robots.txt dan .htaccess sebagai satu ZIP.</p></div>`
      + `<div data-slot="body" class="${cardBody}"><div class="space-y-3"><button type="button" class="rounded-md font-medium inline-flex items-center justify-center gap-1.5 w-full px-2.5 py-1.5 text-sm text-inverted bg-primary hover:bg-primary/75 transition-colors"><span class="truncate">Generate Sekarang</span></button>`
      + `<p class="text-xs text-muted">Halaman aktif: /promo/toto-4d/ — ZIP menaruhnya di outputs/promo/toto-4d/.</p></div></div></div>`
      + `<div data-slot="root" class="${cardRoot}"><div data-slot="header" class="${cardHead}"><h3 class="text-sm font-semibold">robots.txt</h3></div>`
      + `<div data-slot="body" class="${cardBody}"><div class="space-y-3"><textarea rows="4" readonly class="${textareaCls}">${robots}</textarea>`
      + `<button type="button" class="${copyBtnCls}"><span class="truncate">Copy robots.txt</span></button>`
      + `<p class="text-xs text-muted">Perhatian. Kalau domain sudah punya robots.txt, misalnya dari WordPress, jangan timpa file itu. Salin baris Sitemap di atas ke robots.txt yang sudah ada. Satu robots.txt boleh berisi beberapa baris Sitemap, satu baris untuk tiap sitemap. File robots.txt di ZIP ini hanya untuk digabung, bukan untuk menimpa.</p></div></div></div>`
      + `</div>`
    const card = panel.querySelector('textarea')
    const rect = card?.getBoundingClientRect()
    return { staged: true, robotsShown: card?.value === robots, cardTop: rect ? Math.round(rect.top) : null }
  })
  console.log('generate panel staged:', JSON.stringify(staged))
  await editor.evaluate(() => {
    const panel = document.querySelector('aside .min-h-0.flex-1')
    const card = panel?.querySelector('textarea')
    if (panel && card) panel.scrollTop = card.getBoundingClientRect().top + panel.scrollTop - 120
  })
  await sleep(800)
  await editor.screenshot({ path: `${root}shot-robots-card.png` })
  console.log('shot-robots-card.png saved')
} finally {
  await browser.close()
}
