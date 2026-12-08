/**
 * Verify the Midas theme build: imports the REAL builder
 * (app/utils/buildTheme.ts) via Node type-stripping, builds the human HTML
 * and AMP with the default preview values, checks leaks / unresolved
 * tokens / AMP links, then renders the built files in sandboxed Chromium
 * via file:// with local assets (sandboxed Chromium has no network at all,
 * so the page is served from /tmp with a relative `assets/` folder).
 *
 * Usage: node scripts/verify-midas.mjs
 * Writes: /tmp/lpgen-verify/toto-4d.html, toto-4d-amp.html, screenshots.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, ampPathFor, ampPlacementFor, ampUrlFor, findRemainingBindings, findUnresolvedManifestTokens, resolveAmpUrl } from '../app/utils/buildTheme.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { buildHtaccess, geoHtaccessLines, injectHumanRedirect, isBotUserAgent, parseCountryList } from '../app/utils/geoCloak.ts'
import { extractLocs, pagesToCsv, parseArrayText, parseCsv, slugFromUrl, slugify } from '../app/utils/importExport.ts'
import { buildOutputsZip, globalSitemapXml, pageSitemapXml } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
// NOTE: must live under ~/workspace — the sandboxed Chromium cannot see /tmp.
const outDir = `${root}.verify`
mkdirSync(outDir, { recursive: true })

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const bot = readFileSync(`${root}themes/midas/bot.html`, 'utf8')

// Default preview values (same as the app).
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'

const settings = {
  domainDasar: 'https://brandkamu.id',
  domainTujuan: 'https://tujuan.example',
  slug: 'toto-4d',
  assetBase: 'assets/'
}

const html = buildTheme(template, manifest, pageState, settings)
const ampHtml = buildTheme(amp, manifest, pageState, settings)
const botHtml = buildBot(bot, manifest, pageState, settings)

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// --- Static checks on the built human HTML ---
const leaks = ['SULTANSLOT', 'RUMAH TOTO SLOT', 'SRIWIJAYATOTO', 'ttfootmassage']
const leakHits = leaks.filter(w => html.toLowerCase().includes(w.toLowerCase()))
check('html: 0 brand leaks', leakHits.length === 0, leakHits.join(', ') || 'none found')
check('html: 0 unresolved manifest tokens', findUnresolvedManifestTokens(html, manifest).length === 0)
const remaining = findRemainingBindings(html)
const simpleLeft = Object.entries(remaining).filter(([t]) => /^[A-Za-z0-9_]+$/.test(t))
check('html: 0 unresolved simple {{tokens}} (Samsung bindings preserved)', simpleLeft.length === 0,
  `${Object.keys(remaining).length} distinct bindings left, e.g. ${Object.keys(remaining).slice(0, 5).join(', ')}`)
check('html: Samsung bindings preserved', Object.keys(remaining).length > 100, `${Object.keys(remaining).length} distinct`)
check('html: canonical URL', html.includes('https://brandkamu.id/toto-4d/'))
check('html: hero resolves to asset', html.includes('assets/placeholder-phone.jpg'))
check('html: reviews rendered (6 cards x2 for marquee)', (html.match(/class="dwtm-b"/g) ?? []).length === 12,
  `${(html.match(/class="dwtm-b"/g) ?? []).length} cards`)
check('html: exactly one gacorPopup, no popupOverlay',
  (html.match(/id="gacorPopup"/g) ?? []).length === 1 && !html.includes('popupOverlay'))

// --- Static checks on the built AMP ---
check('amp: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(ampHtml))
const ampAnchors = [...ampHtml.matchAll(/<a[^>]+href="([^"]+)"/g)].map(m => m[1])
const ampToTujuan = ampAnchors.filter(h => h === 'https://tujuan.example').length
check('amp: all 16 {{domain_tujuan}} substituted', ampToTujuan === 16, `${ampToTujuan}/16 anchors to tujuan.example`)
// The remaining anchors are NOT builder misses: 5 use the manifest's
// button-URL placeholder defaults (example.com/login, example.com/daftar)
// and 1 is a "#" footer link. Flagged for DIAN, not fixed here.
const ampOther = ampAnchors.filter(h => h !== 'https://tujuan.example')
console.log(`INFO  amp: other anchors (${ampOther.length}): ${[...new Set(ampOther)].join(', ')}`)
check('amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(ampHtml, manifest).length === 0)
check('amp: 0 unresolved {{domain_tujuan}}/{{canonical_url}}', !ampHtml.includes('{{domain_tujuan}}') && !ampHtml.includes('{{canonical_url}}'))
check('amp: canonical URL', ampHtml.includes('https://brandkamu.id/toto-4d/'))
// AMP references game gifs / logo.png that are NOT in the theme assets folder.
const ampAssets = [...ampHtml.matchAll(/assets\/+([A-Za-z0-9._-]+)/g)].map(m => m[1])
const missingAmpAssets = [...new Set(ampAssets)].filter(f => !existsSync(`${root}themes/midas/assets/${f}`))
// INFO, not a builder failure: the AMP source references 8 files that were
// never downloaded into the theme's assets folder (see report).
console.log(`INFO  amp: referenced assets missing from themes/midas/assets (${missingAmpAssets.length}): ${missingAmpAssets.join(', ') || 'none'}`)

// --- Static checks on the built BOT ---
check('bot: title/H1/brand present',
  botHtml.includes('<title>Brand Kamu: Link Situs Slot777 Resmi') && botHtml.includes('<h1>Brand Kamu:') && botHtml.includes('Brand Kamu'))
check('bot: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(botHtml))
check('bot: no scripts or redirects', !/<script/i.test(botHtml) && !/location\.href|window\.location|http-equiv="refresh"/i.test(botHtml))
check('bot: no gtag', !/gtag|googletagmanager/i.test(botHtml))
check('bot: has rel="amphtml"', botHtml.includes('rel="amphtml"') && botHtml.includes('https://brandkamu.id/toto-4d/amp/'))
check('bot: meta lpgen-variant="bot"', botHtml.includes('name="lpgen-variant" content="bot"'))
check('bot: 0 unresolved manifest tokens', findUnresolvedManifestTokens(botHtml, manifest).length === 0)
check('bot: no {{bot_sections}} left', !botHtml.includes('{{bot_sections}}'))
check('bot: info section renders', botHtml.includes('id="info"') && botHtml.includes('INFORMASI SITUS SLOT GACOR') && botHtml.includes('777+ JUTA PENGGUNA'))
check('bot: offers section renders', botHtml.includes('id="pilihan"') && botHtml.includes('BONUS NEW MEMBER 100%'))
check('bot: article section renders', botHtml.includes('id="artikel"') && botHtml.includes('Informasi Slot Gacor Viral Hari Ini'))
check('bot: games section renders (6 games)', (botHtml.match(/<figure>/g) ?? []).length === 6 && botHtml.includes('Zeus') && botHtml.includes('Gatotkaca'))
check('bot: reviews section renders', botHtml.includes('id="ulasan"') && botHtml.includes('Valko') && botHtml.includes('Sato'))

// --- Unit checks on the geo/cloak + import/export utils ---
check('geo: bot UA detected, normal UA not',
  isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')
  && isBotUserAgent('bingbot/2.0')
  && !isBotUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'))
const redirectHtml = injectHumanRedirect('<html><body><p>hi</p></body></html>', 'https://tujuan.example/')
check('geo: redirect injected before </body>, idempotent, no-op on empty URL',
  redirectHtml.includes('data-lpgen-human-redirect')
  && redirectHtml.indexOf('data-lpgen-human-redirect') < redirectHtml.indexOf('</body>')
  && injectHumanRedirect(redirectHtml, 'https://tujuan.example/') === redirectHtml
  && injectHumanRedirect('<html><body>x</body></html>', '') === '<html><body>x</body></html>')
check('geo: htaccess block = 4 lines, allow = 6, off = 0',
  geoHtaccessLines('block', ['ID', 'SG'], 'toto-4d').length === 4
  && geoHtaccessLines('allow', ['ID'], 'toto-4d').length === 6
  && geoHtaccessLines('off', ['ID'], 'toto-4d').length === 0)
check('geo: country list parsed + deduped',
  JSON.stringify(parseCountryList('id, SG, id, USA')) === JSON.stringify(['ID', 'SG']))
check('import: slugify', slugify('Slot Gacor Hari Ini') === 'slot-gacor-hari-ini' && slugify('') === 'halaman')
const csvRows = parseCsv('slug,brand,judul,meta,deskripsi,tombol,url\ntoto-4d,Brand Kamu,Judul,Meta,,LOGIN,https://example.com/login')
check('import: CSV parsed', csvRows.length === 1 && csvRows[0].slug === 'toto-4d' && csvRows[0].judul === 'Judul')
check('import: CSV export round-trips',
  pagesToCsv([{ slug: 'toto-4d', brand: 'Brand Kamu', state: { title: 'Judul', meta_description: 'Meta', button1_text: 'LOGIN', button1_url: 'https://example.com/login' } }])
  === 'slug,brand,judul,meta,deskripsi,tombol,url\ntoto-4d,Brand Kamu,Judul,Meta,,LOGIN,https://example.com/login')
check('import: sitemap locs extracted',
  JSON.stringify(extractLocs('<urlset><url><loc>https://contoh.id/a</loc></url><url><loc>https://contoh.id/b</loc></url></urlset>'))
  === JSON.stringify(['https://contoh.id/a', 'https://contoh.id/b']))
check('import: slug from URL', slugFromUrl('https://contoh.id/slot-gacor/') === 'slot-gacor' && slugFromUrl('https://contoh.id/') === 'halaman')
check('import: array phrases parsed + deduped',
  JSON.stringify(parseArrayText('toto 4d\nslot gacor\ntoto 4d\n')) === JSON.stringify(['toto 4d', 'slot gacor']))

// --- AMP path + sitemap + .htaccess + ZIP export ---
const ampSettings = { ...settings, ampPath: 'amp-custom' }
check('amp: amphtml uses the custom AMP path', buildTheme(template, manifest, pageState, ampSettings).includes('https://brandkamu.id/toto-4d/amp-custom/'))
check('amp: ampPathFor defaults to amp', ampPathFor({}) === 'amp' && ampPathFor({ amp_path: 'amp-custom' }) === 'amp-custom' && ampPathFor({ amp_path: '/amp-v2/' }) === 'amp-v2')
check('amp: resolveAmpUrl prefers the custom amphtml field', resolveAmpUrl({ amphtml: 'https://contoh.id/khusus/' }, settings) === 'https://contoh.id/khusus/' && resolveAmpUrl({}, settings) === 'https://brandkamu.id/toto-4d/amp/')
check('amp: ampUrlFor', ampUrlFor({ ...settings, ampPath: 'amp-v2' }) === 'https://brandkamu.id/toto-4d/amp-v2/')
// --- Root-level AMP placement: the AMP file follows the resolved AMP URL ---
const rootAmp = ampPlacementFor({ amphtml: 'https://brandkamu.id/memek/' }, settings)
check('amp: same-domain custom AMP URL places the file at the root',
  rootAmp.dir === 'memek' && rootAmp.target === '/memek/' && rootAmp.external === false)
const relAmp = ampPlacementFor({ amphtml: '/memek' }, settings)
check('amp: root-relative custom AMP URL places the file at the root',
  relAmp.dir === 'memek' && relAmp.target === '/memek/' && relAmp.external === false)
const nestedAmp = ampPlacementFor({ amphtml: 'https://brandkamu.id/amp/toto-4d/' }, settings)
check('amp: nested same-domain AMP URL keeps its path',
  nestedAmp.dir === 'amp/toto-4d' && nestedAmp.target === '/amp/toto-4d/' && nestedAmp.external === false)
const extAmp = ampPlacementFor({ amphtml: 'https://amp.contoh.id/toto-4d/' }, settings)
check('amp: different-domain AMP URL keeps under-slug placement, flagged external',
  extAmp.dir === 'toto-4d/amp' && extAmp.target === 'https://amp.contoh.id/toto-4d/' && extAmp.external === true)
const defAmp = ampPlacementFor({}, settings)
check('amp: no custom AMP URL keeps the default under-slug placement',
  defAmp.dir === 'toto-4d/amp' && defAmp.target === '/toto-4d/amp/' && defAmp.external === false)
check('amp: AMP URL equal to the page URL falls back under the slug',
  ampPlacementFor({ amphtml: 'https://brandkamu.id/toto-4d/' }, settings).dir === 'toto-4d/amp')
const testPages = [
  { slug: 'toto-4d', brand: 'Brand Kamu', state: pageState },
  { slug: 'data-macau', brand: 'Brand Kamu', state: { ...pageState, amp_path: 'amp-custom' } }
]
const globalSitemap = globalSitemapXml(testPages, 'https://brandkamu.id')
check('sitemap: global lists pages + AMP URLs',
  globalSitemap.includes('<loc>https://brandkamu.id/toto-4d/</loc>')
  && globalSitemap.includes('<loc>https://brandkamu.id/toto-4d/amp/</loc>')
  && globalSitemap.includes('<loc>https://brandkamu.id/data-macau/amp-custom/</loc>')
  && (globalSitemap.match(/<url>/g) ?? []).length === 4)
const pageSitemap = pageSitemapXml(testPages[1], 'https://brandkamu.id')
check('sitemap: per-page lists its own + AMP URL',
  pageSitemap.includes('<loc>https://brandkamu.id/data-macau/</loc>')
  && pageSitemap.includes('<loc>https://brandkamu.id/data-macau/amp-custom/</loc>')
  && pageSitemap.includes('<lastmod>'))
const htaccess = buildHtaccess({
  geoMode: 'block', geoCountries: ['ID', 'SG'], cloakOn: true, cloakUrl: 'https://tujuan.example/',
  mobileAmpOn: true, pages: [{ slug: 'toto-4d', ampPath: 'amp' }, { slug: 'data-macau', ampPath: 'amp-custom' }]
})
check('htaccess: geo rules present', htaccess.includes('CF-IPCountry') && htaccess.includes('(ID|SG)') && htaccess.includes('[F,L]'))
check('htaccess: mobile AMP redirect uses each page AMP path', htaccess.includes('/toto-4d/amp/') && htaccess.includes('/data-macau/amp-custom/'))
check('htaccess: cloaking redirects humans to tujuan, not bots', htaccess.includes('https://tujuan.example/') && htaccess.includes('googlebot') && htaccess.includes('[R=302,L]'))
const htaccessV2 = buildHtaccess({ geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '', mobileAmpOn: true, pages: [{ slug: 'toto-4d', ampPath: 'amp-v2' }] })
check('htaccess: AMP path change is reflected', htaccessV2.includes('/toto-4d/amp-v2/') && !htaccessV2.includes('/toto-4d/amp/'))
if (existsSync(`${root}public/themes/midas/assets.json`)) {
  const assetList = JSON.parse(readFileSync(`${root}public/themes/midas/assets.json`, 'utf8'))
  check('assets: assets.json lists theme assets', Array.isArray(assetList) && assetList.length > 100 && assetList.includes('placeholder-phone.jpg'), `${assetList.length} files`)
} else {
  check('assets: assets.json lists theme assets', false, 'public/themes/midas/assets.json missing (run the sync script)')
}
const zipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/',
  mobileAmpOn: true, assetFiles: ['placeholder-phone.jpg'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const zip = await JSZip.loadAsync(await zipResult.blob.arrayBuffer())
const zipFiles = Object.keys(zip.files)
const expectedZipFiles = ['outputs/toto-4d/index.html', 'outputs/toto-4d/amp/index.html', 'outputs/toto-4d/sitemap.xml', 'outputs/data-macau/index.html', 'outputs/data-macau/amp-custom/index.html', 'outputs/data-macau/sitemap.xml', 'outputs/sitemap.xml', 'outputs/.htaccess', 'outputs/assets/placeholder-phone.jpg']
check('zip: outputs/ structure', expectedZipFiles.every(f => zipFiles.includes(f)), `${zipFiles.length} files`)
const zipHtml = await zip.file('outputs/toto-4d/index.html').async('string')
check('zip: downloaded HTML carries the cloak redirect', zipHtml.includes('data-lpgen-human-redirect'))
check('zip: page HTML uses shared ../assets/', zipHtml.includes('../assets/placeholder-phone.jpg'))
check('zip: AMP HTML uses shared ../../assets/', (await zip.file('outputs/toto-4d/amp/index.html').async('string')).includes('../../assets/placeholder-phone.jpg'))

// --- Root-level AMP ZIP: custom same-domain URL moves the AMP file ---
const rootAmpPages = [
  { slug: 'toto-4d', brand: 'Brand Kamu', state: { ...pageState, amphtml: 'https://brandkamu.id/memek/' } }
]
const rootZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest, pages: rootAmpPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: true, assetFiles: ['placeholder-phone.jpg'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const rootZip = await JSZip.loadAsync(await rootZipResult.blob.arrayBuffer())
const rootZipFiles = Object.keys(rootZip.files)
check('zip: root-level AMP file at outputs/memek/',
  rootZipFiles.includes('outputs/memek/index.html') && !rootZipFiles.includes('outputs/toto-4d/amp/index.html'), `${rootZipFiles.length} files`)
check('zip: root-level AMP uses shared ../assets/', (await rootZip.file('outputs/memek/index.html').async('string')).includes('../assets/placeholder-phone.jpg'))
const rootHtaccess = await rootZip.file('outputs/.htaccess').async('string')
check('zip: root-level AMP mobile redirect points to /memek/', rootHtaccess.includes('RewriteRule ^toto-4d/?$ /memek/ [R=302,L]'))
const rootSitemap = await rootZip.file('outputs/sitemap.xml').async('string')
check('zip: root-level AMP sitemap lists the custom URL', rootSitemap.includes('<loc>https://brandkamu.id/memek/</loc>'))
check('amp: built HTML links amphtml to the custom URL', buildTheme(template, manifest, rootAmpPages[0].state, settings).includes('https://brandkamu.id/memek/'))

// --- Toast feedback on Generate / download actions ---
const editorSrc = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('toast: editor uses useToast', editorSrc.includes('const toast = useToast()'))
const toastTitles = ['Halaman berhasil di-generate', 'HTML diunduh', 'AMP diunduh', 'BOT diunduh', 'Sitemap diunduh', 'ZIP diunduh', 'HTML disalin']
check('toast: all Generate/export actions notify', toastTitles.every(t => editorSrc.includes(`'${t}'`)), `${toastTitles.length} titles`)
check('toast: Generate toast names slug and time', editorSrc.includes('notify(\'Halaman berhasil di-generate\', `${slug.value || \'page\'} · Dibangun ${generatedAt.value}`'))
const appSrc = readFileSync(`${root}app/app.vue`, 'utf8')
check('toast: toaster pinned to top-right', appSrc.includes(':toaster=') && appSrc.includes('position: \'top-right\''))
check('toast: duration 8s', editorSrc.includes('duration: 8000'))

// --- Write built files for the browser checks ---
writeFileSync(`${outDir}/toto-4d.html`, html)
writeFileSync(`${outDir}/toto-4d-amp.html`, ampHtml)
writeFileSync(`${outDir}/toto-4d-bot.html`, botHtml)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/midas/assets`, assetsLink, 'dir')
}
console.log(`\nBuilt files: ${outDir}/toto-4d.html (${html.length} bytes), ${outDir}/toto-4d-amp.html (${ampHtml.length} bytes), ${outDir}/toto-4d-bot.html (${botHtml.length} bytes)`)

// --- Browser checks (Puppeteer, sandboxed Chromium, file://) ---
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
  await page.goto(`file://${outDir}/toto-4d.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.evaluate(() => document.querySelector('.lp-hero-card')?.scrollIntoView())
  await sleep(1000)

  const heroBg = await page.evaluate(() => {
    const el = document.querySelector('.lp-hero-card')
    if (!el) {
      return null
    }
    const cs = getComputedStyle(el)
    return cs.backgroundImage
  })
  const heroGold = typeof heroBg === 'string' && heroBg.includes('linear-gradient')
    && (heroBg.includes('134, 110, 1') || heroBg.includes('218, 178, 1'))
  check('browser: hero card renders gold gradient (#866e01 family)', heroGold, (heroBg ?? 'no .lp-hero-card').slice(0, 160))
  await page.screenshot({ path: `${outDir}/shot-built-hero.png` })

  const popupState = () => page.evaluate(() => {
    const el = document.getElementById('gacorPopup')
    if (!el) {
      return { exists: false }
    }
    const cs = getComputedStyle(el)
    return { exists: true, display: cs.display, opacity: cs.opacity }
  })
  const waitPopupVisible = async () => {
    for (let i = 0; i < 20; i++) {
      const s = await popupState()
      if (s.display === 'flex' && Number(s.opacity) > 0.9) {
        return true
      }
      await sleep(500)
    }
    return false
  }

  // 1. Popup auto-shows; close via X.
  check('browser: gacor-card auto-shows', await waitPopupVisible(), JSON.stringify(await popupState()))
  await page.screenshot({ path: `${outDir}/shot-built-popup.png` })
  await page.evaluate(() => document.querySelector('#gacorPopup button[aria-label="Tutup popup"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await sleep(700)
  const afterX = await popupState()
  check('browser: popup closes via X', afterX.display === 'none', JSON.stringify(afterX))

  // 2. Close via backdrop click.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.evaluate(() => document.querySelector('.lp-hero-card')?.scrollIntoView())
  check('browser: gacor-card re-shows after reload', await waitPopupVisible())
  await page.mouse.click(10, 10) // top-left corner = backdrop, outside the card
  await sleep(700)
  const afterBackdrop = await popupState()
  check('browser: popup closes via backdrop click', afterBackdrop.display === 'none', JSON.stringify(afterBackdrop))

  // 3. Close via Escape.
  await page.reload({ waitUntil: 'domcontentloaded' })
  check('browser: gacor-card re-shows after 2nd reload', await waitPopupVisible())
  await page.keyboard.press('Escape')
  await sleep(700)
  const afterEsc = await popupState()
  check('browser: popup closes via Escape', afterEsc.display === 'none', JSON.stringify(afterEsc))
  const popupCount = await page.evaluate(() => ({
    gacor: document.querySelectorAll('#gacorPopup').length,
    overlay: document.querySelectorAll('#popupOverlay').length
  }))
  check('browser: gacor-card is the only popup', popupCount.gacor === 1 && popupCount.overlay === 0, JSON.stringify(popupCount))

  // 4. AMP render (boilerplate hides body up to 8s when the CDN runtime is unreachable).
  const ampPage = await browser.newPage()
  await ampPage.setViewport({ width: 1280, height: 900 })
  await ampPage.goto(`file://${outDir}/toto-4d-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(10500)
  const ampVisible = await ampPage.evaluate(() => {
    const cs = getComputedStyle(document.body)
    return { visibility: cs.visibility, text: document.body.innerText.slice(0, 120) }
  })
  check('browser: AMP body visible after boilerplate timeout', ampVisible.visibility === 'visible', JSON.stringify(ampVisible))
  const ampDom = await ampPage.evaluate(() => ({
    anchorsToTujuan: [...document.querySelectorAll('a[href]')].filter(a => a.getAttribute('href') === 'https://tujuan.example').length,
    anchorsTotal: document.querySelectorAll('a[href]').length,
    popup: document.querySelectorAll('#gacorPopup, #popupOverlay').length
  }))
  check('browser: AMP has 16 anchors to tujuan.example in DOM', ampDom.anchorsToTujuan === 16, JSON.stringify(ampDom))
  check('browser: AMP has no popup in DOM', ampDom.popup === 0)
  await ampPage.screenshot({ path: `${outDir}/shot-built-amp.png` })
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
