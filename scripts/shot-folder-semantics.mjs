/**
 * Screenshot proof for the corrected Folder semantics.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as the other shot scripts:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Stages the Folder input (wp-content/directions), the Slug input
 *     (faq), the direct URL line and the sidebar path, since those are
 *     client-computed values the SSR cannot show. The staged URL is
 *     slug-only, which is what the real builder produces: the same script
 *     builds a real ZIP with buildOutputsZip and prints its file list,
 *     the real canonical from the built faq HTML, and the real .htaccess
 *     rewrite rules. The ZIP listing is injected into the snapshot as a
 *     proof panel below the editor.
 *
 * Usage: node scripts/shot-folder-semantics.mjs
 * Writes: shot-folder-semantics.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, canonicalUrlFor } from '../app/utils/buildTheme.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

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

// --- Real ZIP build: faq deployed to wp-content/directions, slot at root ---
const zipPages = [
  { slug: 'faq', folder: 'wp-content/directions', brand: 'Brand Kamu', state: pageState },
  { slug: 'slot', brand: 'Brand Kamu', state: pageState }
]
const result = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest, pages: zipPages,
  domainBase: 'https://domain.com', domainTujuan: 'https://tujuan.example',
  geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/',
  mobileAmpOn: true, internalLinksOn: true, internalLinkCount: 2,
  assetFiles: ['placeholder-phone.jpg'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const files = Object.keys(zip.files).filter(f => !f.endsWith('/')).sort()
const faqHtml = await zip.file('outputs/faq/index.html').async('string')
const faqCanonical = (faqHtml.match(/<link rel="canonical" href="([^"]+)"/) || [])[1] ?? ''
const htaccess = await zip.file('outputs/.htaccess').async('string')
const rewriteLines = htaccess.split('\n').filter(l => l.includes('[L]') && !l.includes('[R=') && !l.includes('[F,'))
console.log('ZIP files:', JSON.stringify(files))
console.log('faq canonical:', faqCanonical)
console.log('rewrite lines:', JSON.stringify(rewriteLines))
if (!files.includes('outputs/faq/index.html') || files.some(f => f.startsWith('outputs/wp-content/'))) {
  throw new Error('ZIP layout is wrong: faq must be at outputs/faq/ and no wp-content folder may exist')
}
if (faqCanonical !== 'https://domain.com/faq/') {
  throw new Error(`faq canonical is wrong: ${faqCanonical}`)
}

// --- Real preview HTML for the srcdoc iframe ---
const faqPreview = buildTheme(template, manifest, pageState, {
  domainDasar: 'https://domain.com', domainTujuan: 'https://tujuan.example',
  slug: 'faq', assetBase: '/themes/midas/assets/'
})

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
const iframe = `<iframe srcdoc="${escapeAttr(faqPreview)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingMatch[0], () => iframe)

// Stage the foldered page in the editor: Slug faq, Folder
// wp-content/directions, slug-only preview URL, sidebar path.
const stage = (from, to, label) => {
  if (!ssr.includes(from)) {
    throw new Error(`stage target not found: ${label} — ${from}`)
  }
  ssr = ssr.replace(from, () => to)
}
stage('<input type="text" value placeholder="promo"', '<input type="text" value="wp-content/directions" placeholder="promo"', 'Folder input')
stage('URL langsung: https://brandkamu.id/toto-4d/', 'URL langsung: https://domain.com/faq/', 'direct URL line')
stage('<input type="text" value="https://brandkamu.id/toto-4d/"', '<input type="text" value="https://domain.com/faq/"', 'preview URL bar')
stage('>/toto-4d/<', '>/faq/<', 'sidebar path')
stage('<input type="text" value="toto-4d"', '<input type="text" value="faq"', 'Slug input')

// Proof panel: the real ZIP layout and the real .htaccess rewrite rules.
const esc = v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const proof = `<div style="margin:16px;padding:16px 20px;background:#fff;border:1px solid #e5e7eb;border-radius:8px;font-family:ui-monospace,monospace;font-size:13px;line-height:1.7;color:#111">`
  + `<div style="font-weight:700;font-size:15px;margin-bottom:8px">ZIP layout (real buildOutputsZip output)</div>`
  + files.map(f => `<div>${esc(f)}</div>`).join('')
  + `<div style="margin-top:8px;color:#15803d;font-weight:700">No outputs/wp-content/ in the ZIP. The folder never enters the ZIP layout.</div>`
  + `<div style="margin-top:8px">faq canonical (real built HTML): <b>${esc(faqCanonical)}</b></div>`
  + `<div style="margin-top:8px;font-weight:700">.htaccess rewrite rules (real generated file, after the redirect rules)</div>`
  + rewriteLines.map(l => `<div>${esc(l)}</div>`).join('')
  + `</div>`
if (!ssr.includes('</body>')) {
  throw new Error('no </body> in SSR snapshot')
}
ssr = ssr.replace('</body>', () => `${proof}</body>`)
mkdirSync(outDir, { recursive: true })
writeFileSync(`${outDir}/snap-folder-semantics.html`, ssr)
console.log('snapshot written')

// --- Screenshot ---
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
  await page.goto(`file://${outDir}/snap-folder-semantics.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  await page.evaluate(() => {
    document.getElementById('gacorPopup')?.remove()
    document.querySelector('.lp-popup, #popupOverlay')?.remove()
  })
  await sleep(500)
  await page.screenshot({ path: `${root}shot-folder-semantics.png`, fullPage: true })
  console.log('shot-folder-semantics.png saved')
} finally {
  await browser.close()
}
