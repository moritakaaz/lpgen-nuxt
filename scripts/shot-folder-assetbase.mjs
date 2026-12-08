/**
 * Screenshot proof for the folder-aware assetBase fix.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script builds a real ZIP
 * with buildOutputsZip for a foldered faq page (Folder
 * wp-content/directions, custom AMP URL https://domain.com/slot/), then
 * stages the DEPLOYED layout on disk: the page at stage/faq/index.html
 * and the assets at stage/wp-content/directions/assets/. The browser
 * URL is /faq/, so the relative assetBase ../wp-content/directions/assets/
 * resolves exactly as it does on the live site. A proof banner injected
 * at the top of the staged page shows the assetBase, sample asset srcs
 * taken from the real built HTML, and the real .htaccess rewrite rules.
 * If the assetBase were still ../assets/, the CSS would 404 and the page
 * would render unstyled, which is the broken state DIAN screenshotted.
 *
 * Usage: node scripts/shot-folder-assetbase.mjs
 * Writes: shot-folder-assetbase.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/assetbase-stage`

const manifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/vesper/template.html`, 'utf8')
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'BAJAWATOTO'
pageState.amphtml = 'https://domain.com/slot/'

const result = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest,
  pages: [{ slug: 'faq', folder: 'wp-content/directions', brand: 'BAJAWATOTO', state: pageState }],
  domainBase: 'https://domain.com', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: true, internalLinksOn: false, internalLinkCount: 5,
  assetFiles: [],
  fetchAsset: async (relPath) => {
    try {
      const buf = readFileSync(`${root}themes/vesper/assets/${relPath}`)
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    } catch {
      return null
    }
  }
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const faqHtml = await zip.file('outputs/faq/index.html').async('string')
const ampHtml = await zip.file('outputs/slot/index.html').async('string')
const htaccess = await zip.file('outputs/.htaccess').async('string')

const folderAssetBase = '../wp-content/directions/assets/'
if (!faqHtml.includes(folderAssetBase)) {
  throw new Error('built faq HTML does not use the folder assetBase')
}
if (faqHtml.includes('"../assets/') || faqHtml.includes('src="../assets/')) {
  throw new Error('built faq HTML still references the domain-root assets')
}
if (!ampHtml.includes(folderAssetBase)) {
  throw new Error('built AMP HTML does not use the folder assetBase')
}
const sampleSrcs = [...faqHtml.matchAll(/(?:src|href)="(\.\.\/wp-content\/directions\/assets\/[^"]+)"/g)].map(m => m[1])
const rewriteLines = htaccess.split('\n').filter(l => l.startsWith('RewriteRule'))
console.log('assetBase human:', folderAssetBase)
console.log('assetBase AMP:', folderAssetBase)
console.log('sample srcs:', JSON.stringify(sampleSrcs.slice(0, 4)))
console.log('rewrite rules:', JSON.stringify(rewriteLines))

mkdirSync(`${stage}/faq`, { recursive: true })
mkdirSync(`${stage}/wp-content/directions/assets`, { recursive: true })
for (const name of Object.keys(zip.files)) {
  if (!name.startsWith('outputs/assets/') || name.endsWith('/')) {
    continue
  }
  const rel = name.slice('outputs/assets/'.length)
  const target = `${stage}/wp-content/directions/assets/${rel}`
  mkdirSync(target.slice(0, target.lastIndexOf('/')), { recursive: true })
  writeFileSync(target, await zip.file(name).async('nodebuffer'))
}
console.log('assets staged:', existsSync(`${stage}/wp-content/directions/assets`))

const esc = v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const banner = `<div style="position:relative;z-index:99999;margin:0;padding:14px 18px;background:#052e16;color:#dcfce7;border-bottom:4px solid #16a34a;font-family:ui-monospace,monospace;font-size:13px;line-height:1.7">`
  + `<div style="font-weight:700;font-size:15px">Folder-aware assetBase proof (real buildOutputsZip output)</div>`
  + `<div>Folder: wp-content/directions &nbsp; Slug: faq &nbsp; AMP URL: /slot/</div>`
  + `<div>Human assetBase: <b>${esc(folderAssetBase)}</b> &nbsp; AMP assetBase: <b>${esc(folderAssetBase)}</b></div>`
  + `<div>Sample asset srcs from the built HTML:</div>`
  + sampleSrcs.slice(0, 4).map(s => `<div>&nbsp;&nbsp;${esc(s)}</div>`).join('')
  + `<div style="margin-top:6px">.htaccess rewrite rules (real generated file):</div>`
  + rewriteLines.map(l => `<div>&nbsp;&nbsp;${esc(l)}</div>`).join('')
  + `<div style="margin-top:6px">The page below is the real built faq page, rendered from stage/faq/index.html with its CSS loaded from stage/wp-content/directions/assets/.</div>`
  + `</div>`
if (!faqHtml.includes('<body')) {
  throw new Error('no <body> in built faq HTML')
}
const staged = faqHtml.replace(/<body[^>]*>/, m => `${m}${banner}`)
writeFileSync(`${stage}/faq/index.html`, staged)
console.log('staged page written')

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
  await page.goto(`file://${stage}/faq/index.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3000)
  await page.evaluate(() => {
    document.getElementById('gacorPopup')?.remove()
    document.querySelector('.lp-popup, #popupOverlay')?.remove()
  })
  await sleep(500)
  const state = await page.evaluate(() => {
    const cssLoaded = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.href).filter(h => h.includes('wp-content/directions/assets')).length
    const failed = [...document.querySelectorAll('link[rel="stylesheet"]')].filter(l => !l.sheet).length
    return { cssLoaded, failed, bodyText: document.body.innerText.slice(0, 120) }
  })
  console.log('render state:', JSON.stringify(state))
  await page.screenshot({ path: `${root}shot-folder-assetbase.png`, fullPage: false })
  console.log('shot-folder-assetbase.png saved')
} finally {
  await browser.close()
}
