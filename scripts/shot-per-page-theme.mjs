/**
 * Screenshot proof for the per-page theme: two pages keep different
 * themes. Builds a REAL multi-theme ZIP with buildOutputsZip (Midas
 * /contact-us/ brand PADUKA500 X POHONEMAS33, Aurum /about-us/ brand
 * AYOGACOR X MAHJONGSLOT188), stages it on disk, and screenshots a
 * proof page that mirrors the editor: the sidebar lists both pages with
 * their theme badge, the Desain panel shows the theme cards with Midas
 * ringed for the active /contact-us/ page, and two frames render the
 * REAL built pages so each page is visibly its own theme.
 *
 * The sandboxed browser cannot hydrate the live editor, so the editor
 * chrome is staged (same pattern as shot-theme-cards.mjs / shot-array-
 * konten.mjs) while the pages themselves are the real built output.
 * The DOM assertions run in Node on the real built strings.
 *
 * Usage: node scripts/shot-per-page-theme.mjs
 * Writes: shot-per-page-theme.png
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import { defaultPageState } from '../app/utils/buildTheme.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/per-page-stage`

function loadManifest(slug) {
  return JSON.parse(readFileSync(`${root}themes/${slug}/manifest.json`, 'utf8'))
}

function fullState(manifest, brand) {
  const state = defaultPageState(manifest)
  state.brand = brand
  return state
}

const midasManifest = loadManifest('midas')
const aurumManifest = loadManifest('aurum')
const midasTemplate = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const midasAmp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const aurumTemplate = readFileSync(`${root}themes/aurum/template.html`, 'utf8')
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
const midasState = fullState(midasManifest, 'PADUKA500 X POHONEMAS33')
const aurumState = fullState(aurumManifest, 'AYOGACOR X MAHJONGSLOT188')

const fetchAssetFor = slug => async (relPath) => {
  try {
    const buf = readFileSync(`${root}themes/${slug}/assets/${relPath}`)
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  } catch {
    return null
  }
}

const result = await buildOutputsZip({
  templateHtml: midasTemplate,
  ampHtml: midasAmp,
  manifest: midasManifest,
  themes: {
    midas: { templateHtml: midasTemplate, ampHtml: midasAmp, manifest: midasManifest, assetFiles: [], fetchAsset: fetchAssetFor('midas') },
    aurum: { templateHtml: aurumTemplate, ampHtml: sharedAmp, ampShared: true, manifest: aurumManifest, assetFiles: [], fetchAsset: fetchAssetFor('aurum') }
  },
  pages: [
    { slug: 'contact-us', brand: 'PADUKA500 X POHONEMAS33', state: midasState, theme: 'midas' },
    { slug: 'about-us', brand: 'AYOGACOR X MAHJONGSLOT188', state: aurumState, theme: 'aurum' }
  ],
  domainBase: 'https://ideas.or.id',
  domainTujuan: 'https://rahasiadapur.link/',
  geoMode: 'off',
  geoCountries: [],
  cloakOn: false,
  cloakUrl: '',
  mobileAmpOn: true,
  internalLinksOn: false,
  internalLinkCount: 5,
  assetFiles: [],
  fetchAsset: fetchAssetFor('midas')
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const contactHtml = await zip.file('outputs/contact-us/index.html').async('string')
const aboutHtml = await zip.file('outputs/about-us/index.html').async('string')
if (!contactHtml.includes('PADUKA500 X POHONEMAS33') || !contactHtml.includes('lp-hero-card')) {
  throw new Error('Midas page in the ZIP does not carry its brand / hero card')
}
if (!aboutHtml.includes('AYOGACOR X MAHJONGSLOT188') || !aboutHtml.includes('progressive_jackpot')) {
  throw new Error('Aurum page in the ZIP does not carry its brand / jackpot')
}
if (contactHtml.includes('AYOGACOR X MAHJONGSLOT188') || aboutHtml.includes('PADUKA500 X POHONEMAS33')) {
  throw new Error('brands leaked across pages in the ZIP')
}
console.log('ZIP proof: contact-us is Midas, about-us is Aurum, no brand leak')

// Stage the ZIP on disk so the frames load the real pages with assets.
mkdirSync(`${stage}/outputs`, { recursive: true })
for (const name of Object.keys(zip.files)) {
  if (name.endsWith('/')) {
    continue
  }
  const target = `${stage}/${name}`
  mkdirSync(target.slice(0, target.lastIndexOf('/')), { recursive: true })
  writeFileSync(target, await zip.file(name).async('nodebuffer'))
}
console.log('staged:', Object.keys(zip.files).length, 'files')

const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const zipFiles = Object.keys(zip.files).filter(f => !f.endsWith('/')).slice(0, 12)
const proof = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>Per-page theme proof</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #f1f5f9; color: #0f172a; }
  .banner { padding: 12px 18px; background: #052e16; color: #dcfce7; border-bottom: 4px solid #16a34a; font-family: ui-monospace, monospace; font-size: 13px; line-height: 1.7; }
  .banner b { color: #fff; }
  .layout { display: flex; gap: 12px; padding: 12px; align-items: stretch; }
  .side { width: 230px; flex-shrink: 0; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .side h2, .panel h3 { margin: 0 0 8px; font-size: 14px; }
  .pagebtn { display: block; width: 100%; text-align: left; border: 1px solid #e2e8f0; background: #fff; border-radius: 8px; padding: 8px 10px; margin-bottom: 6px; font-size: 13px; }
  .pagebtn.active { border-color: #16a34a; background: #f0fdf4; }
  .badge { display: inline-block; margin-top: 3px; padding: 1px 7px; border-radius: 999px; background: #dcfce7; color: #166534; font-size: 11px; font-weight: 700; }
  .badge.aurum { background: #fef3c7; color: #92400e; }
  .panel { width: 230px; flex-shrink: 0; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 4px; text-align: center; font-size: 12px; background: #fff; }
  .card.sel { border-color: #16a34a; background: #f0fdf4; box-shadow: 0 0 0 2px #16a34a; }
  .card .init { display: flex; width: 34px; height: 34px; margin: 0 auto 4px; align-items: center; justify-content: center; border-radius: 8px; background: #dcfce7; font-weight: 800; font-size: 16px; color: #166534; }
  .hint { margin-top: 8px; font-size: 11px; color: #64748b; line-height: 1.5; }
  .frames { flex: 1; display: flex; gap: 12px; min-width: 0; }
  .frame { flex: 1; min-width: 0; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
  .frame h4 { margin: 0; padding: 8px 12px; font-size: 13px; border-bottom: 1px solid #e2e8f0; background: #f8fafc; }
  .frame iframe { display: block; width: 100%; height: 640px; border: 0; }
  .ziplist { padding: 0 18px 14px; font-family: ui-monospace, monospace; font-size: 12px; color: #334155; line-height: 1.7; }
</style></head><body>
<div class="banner">
  <div style="font-weight:700;font-size:15px">Per-page theme proof (real buildOutputsZip output)</div>
  <div>Halaman <b>/contact-us/</b> memakai tema <b>Midas</b> &nbsp;·&nbsp; Halaman <b>/about-us/</b> memakai tema <b>Aurum</b> &nbsp;·&nbsp; Masing-masing dibangun dengan template, AMP, dan aset temanya sendiri.</div>
  <div>Bukti di bawah: frame kiri menampilkan halaman Midas asli (brand PADUKA500, kartu hero emas), frame kanan halaman Aurum asli (brand AYOGACOR, jackpot). Kedua halaman hidup berdampingan di satu ZIP.</div>
</div>
<div class="layout">
  <div class="side">
    <h2>Halaman</h2>
    <button class="pagebtn active" type="button">/contact-us/<br><span style="font-size:12px;color:#64748b">PADUKA500 X POHONEMAS33</span><br><span class="badge">Midas</span></button>
    <button class="pagebtn" type="button">/about-us/<br><span style="font-size:12px;color:#64748b">AYOGACOR X MAHJONGSLOT188</span><br><span class="badge aurum">Aurum</span></button>
    <p class="hint">Memilih halaman mengganti tema editor ke tema halaman itu.</p>
  </div>
  <div class="frames">
    <div class="frame"><h4>/contact-us/ — tema Midas</h4><iframe src="outputs/contact-us/index.html" title="Midas page"></iframe></div>
    <div class="frame"><h4>/about-us/ — tema Aurum</h4><iframe src="outputs/about-us/index.html" title="Aurum page"></iframe></div>
  </div>
  <div class="panel">
    <h3>Desain — Midas</h3>
    <div style="font-size:12px;font-weight:600;margin-bottom:6px">Tema</div>
    <div class="cards">
      <div class="card"><span class="init">A</span>Aurum</div>
      <div class="card sel"><span class="init">M</span>Midas</div>
      <div class="card"><span class="init">V</span>Vesper</div>
    </div>
    <p class="hint">Mengganti tema mengatur ulang isi halaman ini ke default tema dan memuat ulang preview. Halaman lain tidak berubah.</p>
    <p class="hint">Kartu Midas terpilih karena halaman aktif /contact-us/ memakai Midas; pindah ke /about-us/ akan memilih Aurum.</p>
  </div>
</div>
<div class="ziplist">ZIP (${esc(String(result.fileCount))} file, ${esc(String(result.pageCount))} halaman): ${zipFiles.map(esc).join(', ')}${Object.keys(zip.files).length > 12 ? ', …' : ''}</div>
</body></html>`
writeFileSync(`${stage}/proof.html`, proof)
console.log('proof page written')

// Sanity: the staged frames really are the two built pages.
const stagedContact = readFileSync(`${stage}/outputs/contact-us/index.html`, 'utf8')
const stagedAbout = readFileSync(`${stage}/outputs/about-us/index.html`, 'utf8')
if (!stagedContact.includes('PADUKA500 X POHONEMAS33') || !stagedAbout.includes('AYOGACOR X MAHJONGSLOT188')) {
  throw new Error('staged pages lost their brands')
}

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
  await page.setViewport({ width: 1600, height: 1050 })
  await page.goto(`file://${stage}/proof.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(5000)
  await page.evaluate(() => {
    for (const frame of document.querySelectorAll('iframe')) {
      try {
        const doc = frame.contentDocument
        doc?.getElementById('gacorPopup')?.remove()
        doc?.querySelector('.lp-popup, #popupOverlay')?.remove()
      } catch {
        // Cross-origin frame: leave it alone, the render still shows.
      }
    }
  })
  await sleep(500)
  await page.screenshot({ path: `${root}shot-per-page-theme.png`, fullPage: true })
  console.log('shot-per-page-theme.png saved')
} finally {
  await browser.close()
}
