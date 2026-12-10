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
import { buildTheme, ampPathFor, ampPlacementFor, ampUrlFor, buildSharedAmp, findRemainingBindings, findUnresolvedManifestTokens, resolveAmpUrl } from '../app/utils/buildTheme.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { spinTextSeeded } from '../app/utils/copyPool.ts'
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
check('html: og:image uses the hero image and matches twitter:image',
  html.includes('<meta property="og:image" content="assets/placeholder-phone.jpg">')
  && html.includes('<meta name="twitter:image" content="assets/placeholder-phone.jpg">'))
check('html: reviews rendered (6 cards x2 for marquee)', (html.match(/class="dwtm-b"/g) ?? []).length === 12,
  `${(html.match(/class="dwtm-b"/g) ?? []).length} cards`)
check('html: exactly one gacorPopup, no popupOverlay',
  (html.match(/id="gacorPopup"/g) ?? []).length === 1 && !html.includes('popupOverlay'))

// --- Static checks on the built AMP ---
check('amp: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(ampHtml))
check('amp: game-card images use object-fit cover (no squish)',
  /\.game-card amp-img \{[^}]*object-fit: cover/.test(ampHtml))
check('amp: game-card amp-img carry object-fit=cover attribute',
  (ampHtml.match(/<amp-img[^>]*width="472"[^>]*object-fit="cover"/g) ?? []).length === 6)
check('amp: game alt is "<game> - <keyword> di <brand>"',
  ampHtml.includes('alt="Zeus - toto 4d di Brand Kamu"')
  && ampHtml.includes('alt="Gatotkaca - toto 4d di Brand Kamu"'))
check('amp: hero alt carries the keyword',
  ampHtml.includes('alt="Banner Brand Kamu Slot Gacor - toto 4d"'))
check('amp: article opens with the description paragraph',
  ampHtml.includes('<p class="lpgen-desc">') && ampHtml.includes('hadir sebagai situs slot777 resmi'))
check('amp: description paragraph keeps the meta description',
  ampHtml.includes('content="Brand Kamu hadir sebagai situs Slot777 resmi yang menyediakan link slot gacor paling viral'))
check('amp: logo amp-img carries object-fit=contain attribute (logo shows whole, not squished)',
  /class="site-logo"[^>]*object-fit="contain"/.test(ampHtml)
  && /\.site-logo \{[^}]*object-fit: contain/.test(ampHtml))
const ampAnchors = [...ampHtml.matchAll(/<a[^>]+href="([^"]+)"/g)].map(m => m[1])
const ampToTujuan = ampAnchors.filter(h => h === 'https://tujuan.example').length
// The article paragraphs and the description slot link their keywords
// to the canonical URL instead of the destination, so those anchors do
// not count toward the {{domain_tujuan}} total below.
const ampTujuanExpected = (amp.match(/\{\{domain_tujuan\}\}/g) ?? []).length
check('amp: all {{domain_tujuan}} substituted', ampToTujuan === ampTujuanExpected, `${ampToTujuan}/${ampTujuanExpected} anchors to tujuan.example`)
// The remaining anchors are NOT builder misses: 5 use the manifest's
// button-URL placeholder defaults (example.com/login, example.com/daftar)
// and 1 is a "#" footer link. Flagged for DIAN, not fixed here.
const ampOther = ampAnchors.filter(h => h !== 'https://tujuan.example')
console.log(`INFO  amp: other anchors (${ampOther.length}): ${[...new Set(ampOther)].join(', ')}`)
check('amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(ampHtml, manifest).length === 0)
check('amp: 0 unresolved {{domain_tujuan}}/{{canonical_url}}', !ampHtml.includes('{{domain_tujuan}}') && !ampHtml.includes('{{canonical_url}}'))
check('amp: canonical URL', ampHtml.includes('https://brandkamu.id/toto-4d/'))
// AMP references logo.png that is NOT in the theme assets folder.
// Game images load from the CDN now, so no game file is referenced here.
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
// Headings and labels carry inline spintax, so the expected text is the
// spun default for this slug, not the first variant. Same seed the
// builder uses: slug + field key, keyword = slug words.
const fieldDefault = key => manifest.fields.find(f => f.key === key)?.default ?? ''
const spun = key => spinTextSeeded(fieldDefault(key), `${settings.slug}:${key}`, 'toto 4d')
check('bot: info section renders', botHtml.includes('id="info"') && botHtml.includes(spun('b_info_title')) && botHtml.includes('777+ JUTA PENGGUNA'))
check('bot: offers section renders', botHtml.includes('id="pilihan"') && botHtml.includes(spun('b_offer1')))
check('bot: article section renders', botHtml.includes('id="artikel"') && botHtml.includes(spun('b_art_h1')))
check('bot: games section renders (6 games)', (botHtml.match(/<figure>/g) ?? []).length === 6 && botHtml.includes('Zeus') && botHtml.includes('Gatotkaca'))
check('bot: game alt is "<game> - <keyword> di <brand>"',
  botHtml.includes('alt="Zeus - toto 4d di Brand Kamu"')
  && botHtml.includes('alt="Gatotkaca - toto 4d di Brand Kamu"'))
check('bot: reviews section renders', botHtml.includes('id="ulasan"') && botHtml.includes('Valko') && botHtml.includes('Sato'))
check('bot: no FAQ section', !botHtml.includes('id="faq"'))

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

// --- Toast feedback on download actions ---
const editorSrc = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('toast: editor uses useToast', editorSrc.includes('const toast = useToast()'))
const toastTitles = ['HTML diunduh', 'AMP diunduh', 'BOT diunduh', 'Sitemap diunduh', 'ZIP diunduh', 'HTML disalin']
check('toast: all export actions notify', toastTitles.every(t => editorSrc.includes(`'${t}'`)), `${toastTitles.length} titles`)
check('toast: no Generate button remains', !editorSrc.includes('Generate Sekarang') && !editorSrc.includes('generateNow'))
const appSrc = readFileSync(`${root}app/app.vue`, 'utf8')
check('toast: toaster pinned to top-right', appSrc.includes(':toaster=') && appSrc.includes('position: \'top-right\''))
check('toast: duration 8s', editorSrc.includes('duration: 8000'))

// --- Shared AMP fallback (themes/shared/amp.html) ---
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
check('shared-amp: template exists', sharedAmp.length > 1000 && sharedAmp.includes('<html amp lang="id">'))
check('shared-amp: no hardcoded leftovers from the DIAN draft (brand, image hosts, LINK_ placeholders)',
  !sharedAmp.includes('GACOR88') && !sharedAmp.includes('veldrive') && !sharedAmp.includes('picsum')
  && !sharedAmp.includes('LINK_') && !sharedAmp.includes('example.com'))
// Inline no-AMP theme manifest (mirrors the temporary themes/test-noamp
// fixture): standard fields + 3 game images + a cyan accent, empty gtag.
const testManifest = {
  name: 'Test NoAMP',
  slug: 'test-noamp',
  fields: [
    { key: 'brand', label: 'Brand', token: '{{brand}}', type: 'text', default: 'TESTBRAND' },
    { key: 'title', label: 'Judul (title)', token: '{{title}}', type: 'text', default: '{brand}: Test Slot Gacor' },
    { key: 'meta_description', label: 'Meta description', token: '{{meta_description}}', type: 'textarea', default: '{brand} adalah situs slot gacor test dengan koleksi permainan populer.' },
    { key: 'h1', label: 'H1', token: '{{h1}}', type: 'text', default: '{brand}: Test Slot Gacor' },
    { key: 'button1_text', label: 'Teks tombol 1', token: '{{button1_text}}', type: 'text', default: 'LOGIN' },
    { key: 'button2_text', label: 'Teks tombol 2', token: '{{button2_text}}', type: 'text', default: 'DAFTAR' },
    { key: 'button1_url', label: 'URL tombol 1', token: '{{button1_url}}', type: 'url', default: 'https://example.com/login' },
    { key: 'button2_url', label: 'URL tombol 2', token: '{{button2_url}}', type: 'url', default: 'https://example.com/daftar' },
    { key: 'canonical', label: 'Canonical URL', token: '{{canonical}}', type: 'url', default: '' },
    { key: 'amphtml', label: 'URL AMP', token: '{{amphtml}}', type: 'url', default: '' },
    { key: 'amp_path', label: 'Path AMP', token: '{{amp_path}}', type: 'text', default: 'amp' },
    { key: 'gtag_id', label: 'ID Google Analytics (gtag)', token: '{{gtag_id}}', type: 'text', default: '' },
    { key: 'favicon', label: 'Favicon', token: '{{favicon}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'logo_image_url', label: 'Gambar logo', token: '{{logo_image_url}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'hero_image_url', label: 'Gambar hero / banner', token: '{{hero_image_url}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'amp_game1_image', label: 'Gambar game AMP 1 (Zeus)', token: '{{amp_game1_image}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'amp_game2_image', label: 'Gambar game AMP 2 (Mahjong Wins)', token: '{{amp_game2_image}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'amp_game3_image', label: 'Gambar game AMP 3 (Starlight Princess)', token: '{{amp_game3_image}}', type: 'image', default: 'placeholder-phone.jpg' },
    { key: 'amp_accent', label: 'Warna aksen AMP', token: '{{amp_accent}}', type: 'text', default: '#22d3ee' },
    { key: 'asset_base', label: 'Asset base', token: '{{asset_base}}', type: 'asset_base', default: 'assets/' }
  ]
}
const testState = {}
for (const field of testManifest.fields) {
  if (field.default !== undefined) {
    testState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
testState.brand = 'Brand Kamu'
const sharedAmpHtml = buildSharedAmp(sharedAmp, testManifest, testState, settings)
check('shared-amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(sharedAmpHtml, testManifest).length === 0)
check('shared-amp: no {{amp_game_grid}} / {{amp_accent}} / {{gtag_id}} left',
  !sharedAmpHtml.includes('{{amp_game_grid}}') && !sharedAmpHtml.includes('{{amp_accent}}') && !sharedAmpHtml.includes('{{gtag_id}}'))
check('shared-amp: brand + H1 + title + meta description from the theme',
  sharedAmpHtml.includes('<title>Brand Kamu: Test Slot Gacor</title>')
  && sharedAmpHtml.includes('<h1>Brand Kamu: Test Slot Gacor</h1>')
  && sharedAmpHtml.includes('Brand Kamu adalah situs slot gacor test dengan koleksi permainan populer.'))
check('shared-amp: game grid renders 3 games from the manifest',
  (sharedAmpHtml.match(/class="game-card"/g) ?? []).length === 3
  && sharedAmpHtml.includes('alt="Zeus - toto 4d di Brand Kamu"')
  && sharedAmpHtml.includes('alt="Mahjong Wins - toto 4d di Brand Kamu"')
  && sharedAmpHtml.includes('alt="Starlight Princess - toto 4d di Brand Kamu"'))
check('shared-amp: description paragraph is dropped when the theme declares no description field',
  !sharedAmpHtml.includes('lpgen-desc') && !sharedAmpHtml.includes('{{description}}'))
check('shared-amp: accent follows the manifest', sharedAmpHtml.includes('#22d3ee') && !sharedAmpHtml.includes('#f8ad17'))
check('shared-amp: no amp-analytics element when gtag is empty', !/<amp-analytics[\s>]/.test(sharedAmpHtml))
check('shared-amp: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(sharedAmpHtml))
check('shared-amp: hero + game images use object-fit cover (no squish)',
  /\.hero amp-img \{[^}]*object-fit: cover/.test(sharedAmpHtml)
  && /\.game-card amp-img \{[^}]*object-fit: cover/.test(sharedAmpHtml))
check('shared-amp: hero + game amp-img carry object-fit=cover attribute (what AMP actually applies)',
  /width="1000" height="1000"[^>]*object-fit="cover"/.test(sharedAmpHtml)
  && (sharedAmpHtml.match(/class="game-card"><amp-img[^>]*object-fit="cover"/g) ?? []).length === 3)
check('shared-amp: header uses a text logo from {{brand}} (no logo amp-img, no invented split)',
  sharedAmpHtml.includes('class="site-logo-text">Brand Kamu</a>')
  && !sharedAmpHtml.includes('class="site-logo"'))
check('shared-amp: bottom nav uses Font Awesome icons like Midas (no Unicode icons)',
  sharedAmpHtml.includes('cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css')
  && sharedAmpHtml.includes('<i class="fas text-lg fa-home"></i>')
  && sharedAmpHtml.includes('<i class="fas text-lg fa-user-plus"></i>')
  && sharedAmpHtml.includes('<i class="fas text-lg fa-user"></i>')
  && sharedAmpHtml.includes('<i class="fa-solid text-lg fa-gift"></i>')
  && sharedAmpHtml.includes('<i class="fas text-lg fa-headset"></i>')
  && /\.text-lg \{[^}]*font-size: 1\.4rem/.test(sharedAmpHtml)
  && !sharedAmpHtml.includes('nav-icon')
  && !sharedAmpHtml.includes('⌂') && !sharedAmpHtml.includes('＋') && !sharedAmpHtml.includes('↪')
  && !sharedAmpHtml.includes('🎁') && !sharedAmpHtml.includes('☏'))
check('shared-amp: megaphone icon sits fixed at the left of the marquee (outside the scrolling text)',
  sharedAmpHtml.includes('<span class="marquee-icon">📢</span>')
  && /\.marquee-icon \{[^}]*flex: 0 0 auto/.test(sharedAmpHtml))
check('shared-amp: JSON-LD present (WebSite/Game, tokenised)',
  sharedAmpHtml.includes('application/ld+json') && sharedAmpHtml.includes('"@type": "Game"')
  && sharedAmpHtml.includes('"name": "Brand Kamu"'))
check('shared-amp: hero box is square 1:1 (1000x1000 responsive, banner shows fully)',
  sharedAmpHtml.includes('width="1000" height="1000" layout="responsive"'))
check('shared-amp: game cards are 472x400',
  (sharedAmpHtml.match(/class="game-card"><amp-img[^>]*width="472" height="400"/g) ?? []).length === 3
  && /\.game-card amp-img \{[^}]*aspect-ratio: 472 \/ 400/.test(sharedAmpHtml))
check('shared-amp: canonical URL + amphtml link', sharedAmpHtml.includes('https://brandkamu.id/toto-4d/'))
const sharedAmpMidas = buildSharedAmp(sharedAmp, manifest, pageState, settings)
check('shared-amp: renders Midas content too (6 games, red accent fallback)',
  (sharedAmpMidas.match(/class="game-card"/g) ?? []).length === 6
  && sharedAmpMidas.includes('Brand Kamu') && sharedAmpMidas.includes('#ff174b')
  && findUnresolvedManifestTokens(sharedAmpMidas, manifest).length === 0)
const cdnGameGifs = [
  'https://veldrive.com/A9rT5BCi/zeus.gif',
  'https://veldrive.com/A9rT5BCi/mahjongwins.gif',
  'https://veldrive.com/A9rT5BCi/starlight.gif',
  'https://veldrive.com/A9rT5BCi/athena.gif',
  'https://veldrive.com/A9rT5BCi/sugarrush.gif',
  'https://veldrive.com/A9rT5BCi/gatotkaca.gif'
]
const gameGifNames = ['zeus.gif', 'mahjongwins.gif', 'starlight.gif', 'athena.gif', 'sugarrush.gif', 'gatotkaca.gif']
check('manifest: six amp_game fields default to the CDN URLs',
  cdnGameGifs.every((url, i) => {
    const f = manifest.fields.find(x => x.key === `amp_game${i + 1}_image`)
    return f && f.default === url
  }))
check('assets: six game GIFs are gone from themes/midas/assets and assets.json',
  gameGifNames.every(f => !existsSync(`${root}themes/midas/assets/${f}`))
  && !JSON.parse(readFileSync(`${root}public/themes/midas/assets.json`, 'utf8')).some(f => f.endsWith('.gif')))
check('amp: Midas game cards load from the CDN (no local GIFs)',
  cdnGameGifs.every(url => ampHtml.includes(`src="${url}"`))
  && gameGifNames.every(f => !ampHtml.includes(`assets/${f}`)))
check('shared-amp: Midas game cards load from the CDN (no local GIFs)',
  cdnGameGifs.every(url => sharedAmpMidas.includes(`src="${url}"`))
  && gameGifNames.every(f => !sharedAmpMidas.includes(`assets/${f}`)))
const sharedAmpNoGames = buildSharedAmp(sharedAmp, { ...testManifest, fields: testManifest.fields.filter(f => !f.key.startsWith('amp_game')) }, testState, settings)
check('shared-amp: game section omitted when the theme declares no games',
  !sharedAmpNoGames.includes('class="game-section"') && !sharedAmpNoGames.includes('{{amp_game_grid}}'))
check('shared-amp: Midas own AMP unchanged (6 game cards, no x-icon.webp)',
  (ampHtml.match(/class="game-card"/g) ?? []).length === 6 && !ampHtml.includes('x-icon.webp')
  && ampHtml.includes('assets/logo.webp'))
check('shared-amp: x-icon.webp no longer reported missing', !missingAmpAssets.includes('x-icon.webp'), missingAmpAssets.join(', ') || 'none missing')
const sharedZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest: testManifest,
  pages: [{ slug: 'test-page', brand: 'Brand Kamu', state: testState }],
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: [],
  fetchAsset: async () => null
})
const sharedZip = await JSZip.loadAsync(await sharedZipResult.blob.arrayBuffer())
const sharedZipAmp = await sharedZip.file('outputs/test-page/amp/index.html').async('string')
check('shared-amp: ZIP AMP file is built from the shared template',
  sharedZipAmp.includes('Brand Kamu: Test Slot Gacor') && sharedZipAmp.includes('Game Populer Pilihan')
  && (sharedZipAmp.match(/class="game-card"/g) ?? []).length === 3)
check('shared-amp: editor shows which AMP is in use',
  editorSrc.includes('AMP: {{ ampSource === \'theme\' ? \'tema\' : ampSource === \'shared\' ? \'bersama\' : \'tidak ada\' }}')
  && editorSrc.includes('Sumber AMP: {{ ampSource === \'theme\' ? \'tema\' : ampSource === \'shared\' ? \'bersama\' : \'tidak ada\' }}')
  && editorSrc.includes('fetchSharedAmp') && editorSrc.includes('buildSharedAmp'))

// --- Full ZIP with the real asset list: game GIFs stay on the CDN ---
const fullAssetFiles = JSON.parse(readFileSync(`${root}public/themes/midas/assets.json`, 'utf8'))
const fullZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest,
  pages: [{ slug: 'toto-4d', brand: 'Brand Kamu', state: pageState }],
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: true, internalLinksOn: false, assetFiles: fullAssetFiles,
  fetchAsset: async (relPath) => {
    try {
      const b = readFileSync(`${root}themes/midas/assets/${relPath}`)
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
    } catch { return null }
  }
})
const fullZip = await JSZip.loadAsync(await fullZipResult.blob.arrayBuffer())
const fullZipFiles = Object.keys(fullZip.files)
check('zip: no game GIFs bundled (CDN now)',
  gameGifNames.every(f => !fullZipFiles.includes(`outputs/assets/${f}`)))
const fullZipAmp = await fullZip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP in the ZIP references the CDN game URLs',
  cdnGameGifs.every(url => fullZipAmp.includes(`src="${url}"`)))
console.log(`INFO  zip: full Midas ZIP is ${(await fullZipResult.blob.arrayBuffer()).byteLength} bytes, ${fullZipFiles.length} entries`)

// --- Write built files for the browser checks ---
writeFileSync(`${outDir}/toto-4d.html`, html)
writeFileSync(`${outDir}/toto-4d-amp.html`, ampHtml)
writeFileSync(`${outDir}/toto-4d-bot.html`, botHtml)
writeFileSync(`${outDir}/test-shared-amp.html`, sharedAmpHtml)
writeFileSync(`${outDir}/test-shared-amp-midas.html`, sharedAmpMidas)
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
  check('browser: AMP has every {{domain_tujuan}} anchor in DOM', ampDom.anchorsToTujuan === ampTujuanExpected, JSON.stringify(ampDom))
  check('browser: AMP has no popup in DOM', ampDom.popup === 0)
  await ampPage.screenshot({ path: `${outDir}/shot-built-amp.png` })

  // 5. Shared AMP fallback render (built from the no-AMP test manifest).
  const sharedPage = await browser.newPage()
  await sharedPage.setViewport({ width: 1280, height: 900 })
  await sharedPage.goto(`file://${outDir}/test-shared-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(10500)
  const sharedDom = await sharedPage.evaluate(() => ({
    visible: getComputedStyle(document.body).visibility === 'visible',
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    gameCards: document.querySelectorAll('.game-card').length,
    popup: document.querySelectorAll('#gacorPopup, #popupOverlay').length,
    text: document.body.innerText.slice(0, 200)
  }))
  check('browser: shared AMP renders the theme brand + H1 + 3 game cards',
    sharedDom.visible && sharedDom.title.startsWith('Brand Kamu: Test Slot Gacor')
    && sharedDom.h1.includes('Brand Kamu: Test Slot Gacor') && sharedDom.gameCards === 3 && sharedDom.popup === 0,
    JSON.stringify(sharedDom))
  await sharedPage.screenshot({ path: `${outDir}/shot-built-shared-amp.png` })
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
