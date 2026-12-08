/**
 * Light-mode + gtag-field screenshots for DIAN's review.
 *
 * Sandboxed Chromium has NO network (not even loopback), so like
 * scripts/shot-app.mjs this script fetches the app's SSR HTML from the
 * running preview server (start it first:
 * `npx nuxt preview --port 3100 --host 127.0.0.1`), inlines the built CSS,
 * strips the /_nuxt/ JS, and injects the BUILT theme HTML as the preview
 * iframe's srcdoc.
 *
 * Differences from shot-app.mjs:
 *  - The browser is told the OS prefers DARK (emulateMediaFeatures).
 *    The app must still render LIGHT (colorMode preference 'light').
 *  - The build under test has the SEO tab as the default active tab
 *    (temporary, reverted after the screenshots), so the new gtag field
 *    is visible in the right panel.
 *
 * Usage: node scripts/shot-lightmode.mjs
 * Writes: shot-lightmode-desktop.png, shot-gtag-field.png (project root).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { buildTheme } from '../app/utils/buildTheme.ts'

import { createRequire } from 'node:module'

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
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const builtHtml = buildTheme(template, manifest, pageState, settings)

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

const loadingDiv = '<div class="flex h-[720px] items-center justify-center p-6 text-center"><p class="max-w-md text-sm text-muted">Memuat tema Midas…</p></div>'
if (!ssr.includes(loadingDiv)) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}

const scrollHelper = `<script>
window.addEventListener('load', function () {
  var f = document.querySelector('iframe');
  function snap() {
    try {
      var doc = f && f.contentDocument;
      var hero = doc && doc.querySelector('.lp-hero-card');
      if (hero) {
        var top = hero.getBoundingClientRect().top + (doc.documentElement.scrollTop || doc.body.scrollTop) - 8;
        doc.documentElement.scrollTop = top;
        doc.body.scrollTop = top;
      }
    } catch (e) {}
  }
  if (f) { f.addEventListener('load', snap); snap(); }
});
</script>`

const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
const snapshot = ssr.replace(loadingDiv, () => iframe).replace('</body>', () => `${scrollHelper}</body>`)
writeFileSync(`${outDir}/snap-lightmode.html`, snapshot)
console.log('snapshot written')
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
  // The OS prefers DARK — the app must still render LIGHT.
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }])
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${outDir}/snap-lightmode.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(6000)
  const mode = await page.evaluate(() => ({
    htmlClass: document.documentElement.className,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    mediaDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    gtagFieldVisible: document.body.innerText.includes('ID Google Analytics (gtag)'),
    gtagHintVisible: document.body.innerText.includes('Format G-XXXXXXXXXX')
  }))
  console.log('color-mode under dark system preference:', JSON.stringify(mode))
  await page.screenshot({ path: `${root}shot-lightmode-desktop.png` })
  console.log('shot-lightmode-desktop.png saved')

  const aside = await page.$('aside.lg\\:w-96')
  if (aside) {
    await aside.screenshot({ path: `${root}shot-gtag-field.png` })
    console.log('shot-gtag-field.png saved (right panel)')
  } else {
    console.log('WARN: right panel aside not found for close-up shot')
  }
} finally {
  await browser.close()
}
