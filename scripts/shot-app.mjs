/**
 * App screenshots for DIAN's review.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. Instead this script:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Injects the BUILT theme HTML (built with the real builder, same
 *     values the app computes) as the preview iframe's srcdoc, plus a
 *     tiny helper that replicates the app's onPreviewLoad scroll of the
 *     gold hero card into view. The popup auto-shows via the theme's own
 *     1.2 s timer, exactly as in the live app.
 *  4. Screenshots desktop (1280x900), mobile (390x844, full page) and AMP.
 *
 * The snapshot files live in .verify/ (Chromium cannot see /tmp).
 * Usage: node scripts/shot-app.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const builtHtml = buildTheme(template, manifest, pageState, settings)
const builtAmp = buildTheme(amp, manifest, pageState, settings)

const ssrRes = await fetch(`${base}/`)
if (!ssrRes.ok) {
  throw new Error(`preview server not reachable at ${base} (HTTP ${ssrRes.status}) — start it with: npx nuxt preview --port 3100 --host 127.0.0.1`)
}
let ssr = await ssrRes.text()

// Inline the built CSS so the snapshot is self-contained.
const cssHrefs = [...ssr.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)].map(m => m[1])
for (const href of cssHrefs) {
  const css = await (await fetch(`${base}${href}`)).text()
  ssr = ssr.replace(
    new RegExp(`<link rel="stylesheet" href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`),
    () => `<style>\n${css}\n</style>`
  )
}
// Strip JS/modulepreload: no hydration offline (would 404 on file://).
ssr = ssr.replace(/<link rel="modulepreload"[^>]*>/g, '')
ssr = ssr.replace(/<link rel="preload" as="fetch"[^>]*>/g, '')
ssr = ssr.replace(/<script type="module"[^>]*src="[^"]*"[^>]*>\s*<\/script>/g, '')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const loadingDiv = '<div class="flex h-[720px] items-center justify-center p-6 text-center"><p class="max-w-md text-sm text-muted">Memuat tema Midas…</p></div>'
if (!ssr.includes(loadingDiv)) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}

const scrollHelper = `<script>
function snapScrollHero() {
  try {
    var f = document.querySelector('iframe');
    var doc = f && f.contentDocument;
    var hero = doc && doc.querySelector('.lp-hero-card');
    if (hero) {
      var top = hero.getBoundingClientRect().top + (doc.documentElement.scrollTop || doc.body.scrollTop) - 8;
      doc.documentElement.scrollTop = top;
      doc.body.scrollTop = top;
    }
  } catch (e) {}
}
window.addEventListener('load', function () {
  var f = document.querySelector('iframe');
  if (f) { f.addEventListener('load', snapScrollHero); snapScrollHero(); }
});
</script>`

function makeSnapshot(built, helper) {
  const iframe = `<iframe srcdoc="${escapeAttr(built)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
  // Use replacer functions: the built HTML contains `$` sequences
  // (e.g. `$'`) which String.replace would interpret as $-patterns.
  return ssr.replace(loadingDiv, () => iframe).replace('</body>', () => `${helper}</body>`)
}

writeFileSync(`${outDir}/snap-desktop.html`, makeSnapshot(builtHtml, scrollHelper))
writeFileSync(`${outDir}/snap-amp.html`, makeSnapshot(builtAmp, ''))
console.log('snapshots written')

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
  await page.goto(`file://${outDir}/snap-desktop.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(6000)
  const state = await page.evaluate(() => {
    const f = document.querySelector('iframe')
    const doc = f?.contentDocument
    const hero = doc?.querySelector('.lp-hero-card')
    const pop = doc?.getElementById('gacorPopup')
    const r = hero?.getBoundingClientRect()
    return {
      heroVisible: !!hero && r && r.top >= 0 && r.top < 720,
      heroBg: hero ? getComputedStyle(hero).backgroundImage.slice(0, 80) : null,
      popupDisplay: pop ? getComputedStyle(pop).display : null,
      popupOpacity: pop ? getComputedStyle(pop).opacity : null
    }
  })
  console.log('desktop preview state:', JSON.stringify(state))
  await page.screenshot({ path: `${root}shot-midas-desktop.png` })
  console.log('shot-midas-desktop.png saved')

  await page.setViewport({ width: 390, height: 844 })
  await page.goto(`file://${outDir}/snap-desktop.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(6000)
  // Viewport shot framed on the preview (fullPage stacks the whole long
  // page with a sticky-header gap; the preview is what matters here).
  await page.evaluate(() => {
    const f = document.querySelector('iframe')
    if (f) {
      window.scrollTo(0, f.getBoundingClientRect().top + window.scrollY - 130)
    }
  })
  await sleep(800)
  await page.screenshot({ path: `${root}shot-midas-mobile.png` })
  console.log('shot-midas-mobile.png saved')

  const ampPage = await browser.newPage()
  await ampPage.setViewport({ width: 1280, height: 900 })
  await ampPage.goto(`file://${outDir}/snap-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(13000) // AMP boilerplate hides the body for up to 8s offline
  const ampState = await ampPage.evaluate(() => {
    const f = document.querySelector('iframe')
    const doc = f?.contentDocument
    return { bodyVisible: doc ? getComputedStyle(doc.body).visibility : null }
  })
  console.log('amp preview state:', JSON.stringify(ampState))
  await ampPage.screenshot({ path: `${root}shot-midas-amp.png` })
  console.log('shot-midas-amp.png saved')
} finally {
  await browser.close()
}
