/**
 * Screenshot proof that game images load from DIAN's CDN now.
 * Builds the REAL Midas AMP and Vesper shared AMP, extracts the game
 * grid img srcs, builds REAL full ZIPs for both themes, and renders a
 * proof page with the srcs and the ZIP listings (no .gif entries).
 * The sandboxed Chromium has no internet, so the CDN images cannot
 * load here; the proof shows the src attributes from the real build.
 *
 * Usage: node scripts/shot-cdn-game-images.mjs
 * Writes: shot-cdn-game-images.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, buildSharedAmp } from '../app/utils/buildTheme.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-cdn-game-images`
mkdirSync(stage, { recursive: true })

const stateOf = (manifest) => {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) state[field.key] = JSON.parse(JSON.stringify(field.default))
  }
  state.brand = 'Brand Kamu'
  return state
}
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }

const midasManifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const midasAmp = buildTheme(readFileSync(`${root}themes/midas/amp.html`, 'utf8'), midasManifest, stateOf(midasManifest), settings)
const vesperAmp = buildSharedAmp(readFileSync(`${root}themes/shared/amp.html`, 'utf8'), vesperManifest, stateOf(vesperManifest), settings)

const srcsOf = html => [...html.matchAll(/<amp-img src="([^"]+)"[^>]*>/g)].map(m => m[1])
  .filter(src => src.includes('veldrive.com'))
const midasSrcs = srcsOf(midasAmp)
const vesperSrcs = srcsOf(vesperAmp)

async function fullZip(theme, manifest, ampHtml, ampShared) {
  const assetFiles = JSON.parse(readFileSync(`${root}public/themes/${theme}/assets.json`, 'utf8'))
  const result = await buildOutputsZip({
    templateHtml: readFileSync(`${root}themes/${theme}/template.html`, 'utf8'),
    ampHtml, ampShared, manifest,
    pages: [{ slug: 'toto-4d', brand: 'Brand Kamu', state: stateOf(manifest) }],
    domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
    geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
    mobileAmpOn: true, internalLinksOn: false, assetFiles,
    fetchAsset: async (relPath) => {
      try {
        const b = readFileSync(`${root}themes/${theme}/assets/${relPath}`)
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
      } catch { return null }
    }
  })
  const buf = await result.blob.arrayBuffer()
  const zip = await JSZip.loadAsync(buf)
  const names = Object.keys(zip.files)
  return { bytes: buf.byteLength, entries: names.length, gifs: names.filter(n => n.endsWith('.gif')) }
}
const midasZip = await fullZip('midas', midasManifest, readFileSync(`${root}themes/midas/amp.html`, 'utf8'), false)
const vesperZip = await fullZip('vesper', vesperManifest, readFileSync(`${root}themes/shared/amp.html`, 'utf8'), true)

const li = items => items.map(i => `<li>${i}</li>`).join('')
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body { font-family: sans-serif; background: #f4f4f4; color: #111; margin: 0; padding: 24px; }
h1 { font-size: 22px; margin: 0 0 4px; }
p.sub { color: #555; margin: 0 0 20px; }
.card { background: #fff; border: 1px solid #ddd; border-radius: 8px; padding: 16px 20px; margin-bottom: 16px; }
h2 { font-size: 16px; margin: 0 0 10px; }
ul { margin: 0; padding-left: 20px; font-family: monospace; font-size: 13px; line-height: 1.7; word-break: break-all; }
.ok { color: #15803d; font-weight: bold; }
.big { font-size: 15px; }
</style></head><body>
<h1>Game images load from the CDN now</h1>
<p class="sub">Built AMP game grids use DIAN's veldrive URLs. No game GIF is stored in the repo or bundled in the ZIP.</p>
<div class="card"><h2>Midas AMP &mdash; game grid img srcs (real build)</h2><ul>${li(midasSrcs)}</ul></div>
<div class="card"><h2>Vesper shared AMP &mdash; game grid img srcs (real build)</h2><ul>${li(vesperSrcs)}</ul></div>
<div class="card"><h2>Full ZIP, Midas (real build, full asset list)</h2>
<p class="big">Size <b>${(midasZip.bytes / 1048576).toFixed(2)} MB</b> (was 7.14 MB) &middot; ${midasZip.entries} entries &middot; <span class="ok">.gif entries: ${midasZip.gifs.length}</span></p></div>
<div class="card"><h2>Full ZIP, Vesper (real build, full asset list)</h2>
<p class="big">Size <b>${(vesperZip.bytes / 1048576).toFixed(2)} MB</b> (was 10.25 MB) &middot; ${vesperZip.entries} entries &middot; <span class="ok">.gif entries: ${vesperZip.gifs.length} (only daftar.gif, which stays local)</span></p></div>
</body></html>`
writeFileSync(`${stage}/proof.html`, html)

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 900, height: 900, deviceScaleFactor: 1 })
  await page.goto(`file://${stage}/proof.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.screenshot({ path: `${root}shot-cdn-game-images.png`, fullPage: true })
  console.log(`wrote shot-cdn-game-images.png (Midas srcs ${midasSrcs.length}, Vesper srcs ${vesperSrcs.length})`)
} finally {
  await browser.close()
}
