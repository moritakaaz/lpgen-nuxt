/**
 * Verify the Aurum theme build: imports the REAL builder
 * (app/utils/buildTheme.ts) via Node type-stripping, builds the human HTML
 * and BOT with the default preview values, builds the shared AMP fallback
 * for this no-AMP theme, then renders the built files in sandboxed Chromium
 * via file:// with local assets.
 *
 * Usage: node scripts/verify-aurum.mjs
 * Writes: .verify/aurum/*.html + screenshots.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, buildSharedAmp, findUnresolvedManifestTokens, applyBrand } from '../app/utils/buildTheme.ts'
import { spinTextSeeded, slugKeyword } from '../app/utils/copyPool.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/aurum`
mkdirSync(outDir, { recursive: true })

const manifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/aurum/template.html`, 'utf8')
const bot = readFileSync(`${root}themes/aurum/bot.html`, 'utf8')
const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')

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
const botHtml = buildBot(bot, manifest, pageState, settings)
const sharedAmpHtml = buildSharedAmp(sharedAmp, manifest, pageState, settings)

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// --- Static checks on the built human HTML ---
const leaks = ['KANGTOTO', 'Kangtoto', 'slotkang', 'GTM-WLDDMC7W', 'ayamketumbar',
  'uitzendbureauszeewolde']
const leakHits = leaks.filter(w => html.toLowerCase().includes(w.toLowerCase()))
check('html: 0 brand/domain leaks', leakHits.length === 0, leakHits.join(', ') || 'none found')
console.log('INFO  html: retained template APK link (kedaigaming.apk) and ambengine footer link, kept 1:1')
check('html: 0 unresolved manifest tokens', findUnresolvedManifestTokens(html, manifest).length === 0)
check('html: canonical URL', html.includes('https://brandkamu.id/toto-4d/'))
check('html: hero resolves to asset', html.includes('assets/placeholder-phone.jpg'))
check('html: logo resolves to asset', html.includes('assets/logo.gif'))
check('html: favicon resolves to asset', html.includes('assets/favicon.png'))
check('html: banner is the hero image', html.includes('src="assets/placeholder-phone.jpg"'))
check('html: no {{asset_base}} left', !html.includes('{{asset_base}}'))

// Custom logo and favicon URLs must drive the header logo and favicon link.
const customState = { ...pageState, logo_image_url: 'https://cdn.example/logo-baja.png', favicon: 'https://cdn.example/favicon-baja.ico' }
const htmlCustom = buildTheme(template, manifest, customState, settings)
check('html: custom logo drives header logo', htmlCustom.includes('<img alt="Logo" loading="lazy" src="https://cdn.example/logo-baja.png"'))
check('html: custom logo leaves no hardcoded logo', !htmlCustom.includes('logo.gif'))
check('html: custom favicon drives favicon link', htmlCustom.includes('<link href="https://cdn.example/favicon-baja.ico" rel="icon" type="image/x-icon" />'))
check('html: custom favicon leaves no hardcoded favicon', !htmlCustom.includes('favicon.png'))
check('html: title/H1 use the brand', html.includes('<title>Brand Kamu - Apa Itu Slot777?')
&& html.includes('>Brand Kamu - Apa Itu Slot777? Kenali Slot Gacor Hari Ini Bisa Jadi Kaya!</h1>'))
check('html: meta description uses the brand',
  html.includes('Apa itu Slot777? Yuk bersama Brand Kamu mengenali situs slot gacor hari ini'))
// Announcements spin per page from the manifest defaults, so the
// expected text comes from the real seeded spin.
const keyword = slugKeyword(settings.slug)
const spunField = (key, seed) => applyBrand(spinTextSeeded(String(pageState[key]), seed, keyword), 'Brand Kamu')
const spunOfferTitle = spunField('b_offer_title', `${settings.slug}:b_offer_title`)
const spunOffer1 = spunField('b_offer1', `${settings.slug}:b_offer1`)
const spunOffer2 = spunField('b_offer2', `${settings.slug}:b_offer2`)
const spunOffer3 = spunField('b_offer3', `${settings.slug}:b_offer3`)
check('html: announcements spin per page',
  html.includes(spunOffer1)
  && html.includes(spunOffer2)
  && html.includes(spunOffer3))
check('html: announcement heading spins per page', html.includes(spunOfferTitle))
// Title and H1 share spinGroup title, so they render identically.
const spunTitle = spunField('title', `${settings.slug}:title`)
check('html: title and H1 render identically',
  html.includes(`<title>${spunTitle}</title>`) && (html.split(spunTitle).length - 1) >= 2)
// Section titles and info copy are manifest fields now.
const fieldByKey = key => manifest.fields.find(field => field.key === key)
check('manifest: 52 fields (42 + 10 section labels)',
  manifest.fields.length === 52, `${manifest.fields.length} fields`)
check('manifest: title + h1 share spinGroup title',
  fieldByKey('title')?.spinGroup === 'title' && fieldByKey('h1')?.spinGroup === 'title')
check('manifest: meta_description spins as longDesc',
  fieldByKey('meta_description')?.spinGroup === 'longDesc')
const newSectionFields = ['b_games_title', 'b_slots_title', 'b_winners_title', 'b_sec_pelayanan',
  'b_feat_service', 'b_avg_time_label', 'b_sec_produk', 'b_feat_product', 'b_sec_bantuan', 'b_feat_other']
check('manifest: section label fields are text tokens',
  newSectionFields.every(key => fieldByKey(key)?.type === 'text' && fieldByKey(key)?.token === `{{${key}}}`))
check('template: meta title is the title token',
  template.includes('<meta content="{{title}}" name="title" />'))
check('template: announcements are offer tokens, hardcode gone',
  template.includes('{{b_offer_title}}') && template.includes('{{b_offer1}}')
  && template.includes('{{b_offer2}}') && template.includes('{{b_offer3}}')
  && !template.includes('Welcome to {{brand}}') && !template.includes('Pemberitahuan\n'))
check('template: section titles are tokens, hardcode gone',
  newSectionFields.every(key => template.includes(`{{${key}}}`))
  && !template.includes('<span>Game Populer</span>') && !template.includes('Video Slots Popular')
  && !template.includes('PEMENANG MESIN SLOT'))
check('template: info h4 labels stay hardcoded (ALL-CAPS, bot labels are title-case)',
  ['DEPOSIT', 'PENARIKAN', 'TARUHAN SLOT', 'TARUHAN TOGEL', 'TARUHAN LIVE KASINO', 'TARUHAN OLAHRAGA']
    .every(label => template.includes(label)))
check('template: b_info4_value stays hardcoded (template perusahan vs manifest perusahaan)',
  template.includes('perusahan'))
check('html: section titles spin per page',
  html.includes(spunField('b_games_title', `${settings.slug}:b_games_title`))
  && html.includes(spunField('b_slots_title', `${settings.slug}:b_slots_title`))
  && html.includes(spunField('b_winners_title', `${settings.slug}:b_winners_title`)))
check('html: info values spin per page',
  html.includes(spunField('b_info3_value', `${settings.slug}:b_info3_value`))
  && html.includes(spunField('b_info5_value', `${settings.slug}:b_info5_value`))
  && html.includes(spunField('b_info6_value', `${settings.slug}:b_info6_value`)))
check('html: login/register buttons use the placeholder URLs',
  html.includes('href="https://example.com/login"') && html.includes('href="https://example.com/daftar"'))
check('html: login/register button labels from the template',
  html.includes('>Masuk<') && html.includes('>Daftar<'))
check('html: GTM container gone, gtag snippet uses the field',
  !html.includes('GTM-WLDDMC7W') && html.includes('gtag/js?id=') && html.includes('gtag(\'config\', \'\')'))
check('html: exactly one popup_modal', (html.match(/id="popup_modal"/g) ?? []).length === 1)
check('html: popup wiring present (lpgen-popup + closed report, no Escape)',
  html.includes('window.addEventListener(\'message\'') && html.includes('event.data.type !== \'lpgen-popup\'')
  && !html.includes('event.key === \'Escape\'') && html.includes('action: \'closed\''))
check('html: popup banner renders the popup banner image',
  html.includes('src="assets/placeholder-phone.jpg" alt="Banner Brand Kamu - toto 4d" class="lpgen-promo-banner"'))
check('template: popup banner token is popup_banner_image_url, main banner token is hero_image_url',
  (template.match(/\{\{popup_banner_image_url\}\}/g) ?? []).length === 1
  && (template.match(/\{\{hero_image_url\}\}/g) ?? []).length === 1
  && template.includes('src="{{popup_banner_image_url}}" alt="Banner {{brand}} - {{keyword}}"'))
check('html: popup has no X close button',
  !html.includes('class="lpgen-popup-close"') && !html.includes('d="M18 6L6 18M6 6l12 12"'))
check('html: popup modal is static (no backdrop/Escape close)',
  html.includes('data-backdrop="static"') && html.includes('data-keyboard="false"'))
check('html: popup footer dismiss button hidden',
  html.includes('id="popup_modal_dismiss_button" style="display: none"'))
check('html: popup title is the H1',
  html.includes('<h4 class="modal-title" id="popup_modal_title">Brand Kamu - Apa Itu Slot777?'))
check('html: popup buttons use the placeholder URLs',
  html.includes('<a href="https://example.com/login" class="lpgen-promo-login">Masuk</a>')
  && html.includes('<a href="https://example.com/daftar" class="lpgen-promo-register">Daftar</a>'))
check('html: jackpot span keeps the live API URL',
  html.includes('id="progressive_jackpot"') && html.includes('data-progressive-jackpot-url="https://jp-api.namesvr.dev"'))
check('html: no mojibake left', !html.includes('\u00c3'))
const htmlAssets = [...new Set([...html.matchAll(/assets\/+([A-Za-z0-9._%/-]+)/g)].map(m => m[1]))]
const missingAssets = htmlAssets.filter(f => !existsSync(`${root}themes/aurum/assets/${decodeURIComponent(f)}`))
console.log(`INFO  html: local assets referenced (${htmlAssets.length}), missing (${missingAssets.length}): ${missingAssets.join(', ') || 'none'}`)
check('html: all local assets exist', missingAssets.length === 0, missingAssets.join(', '))
const cfRefs = [...new Set([...html.matchAll(/https:\/\/dsuown9evwz4y\.cloudfront\.net\/([^"'?\s)]+)/g)].map(m => m[1]))]
console.log(`INFO  html: CloudFront refs kept (${cfRefs.length} distinct files not in the download, retained in place)`)

// --- Static checks on the built BOT ---
check('bot: title/H1/brand present',
  botHtml.includes('<title>Brand Kamu - Apa Itu Slot777?') && botHtml.includes('<h1>Brand Kamu - Apa Itu Slot777?')
  && botHtml.includes('Brand Kamu'))
check('bot: 0 popup markers', !/gacorPopup|popupOverlay|popup_modal|closePopup/i.test(botHtml))
check('bot: no scripts or redirects', !/<script/i.test(botHtml) && !/location\.href|window\.location|http-equiv="refresh"/i.test(botHtml))
check('bot: no gtag', !/gtag|googletagmanager/i.test(botHtml))
check('bot: has rel="amphtml"', botHtml.includes('rel="amphtml"') && botHtml.includes('https://brandkamu.id/toto-4d/amp/'))
check('bot: meta lpgen-variant="bot"', botHtml.includes('name="lpgen-variant" content="bot"'))
check('bot: 0 unresolved manifest tokens', findUnresolvedManifestTokens(botHtml, manifest).length === 0)
check('bot: gold accent (not Vesper pink)', botHtml.includes('#b8860b') && !botHtml.includes('#e75480'))
const infoSection = botHtml.match(/<section id="info">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: info section renders (Deposit + Penarikan + 4 products)',
  botHtml.includes('id="info"') && botHtml.includes('Pelayanan &amp; Produk')
  && infoSection.includes('Deposit') && infoSection.includes('Rata-rata waktu 1 menit')
  && infoSection.includes('Penarikan') && infoSection.includes('Taruhan Slot')
  && infoSection.includes('Taruhan Togel') && infoSection.includes('Taruhan Live Kasino')
  && infoSection.includes('Taruhan Olahraga'))
const offerSection = botHtml.match(/<section id="pilihan">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: offers section renders the 3 announcements',
  botHtml.includes('id="pilihan"') && offerSection.includes(spunOfferTitle)
  && offerSection.includes(spunOffer1)
  && offerSection.includes(spunOffer2))
const gamesSection = botHtml.match(/<section id="permainan">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: games section renders 6 representative games',
  botHtml.includes('id="permainan"') && (gamesSection.match(/<figure>/g) ?? []).length === 6
  && gamesSection.includes('Sweet Bonanza Super Scatter')
  && gamesSection.includes('Gates of Olympus Super Scatter')
  && gamesSection.includes('Mahjong Wins 3 \u2013 Black Scatter')
  && gamesSection.includes('Mahjong Ways 2')
  && gamesSection.includes('assets/Images/providers/PP/vs20swbonsup.webp'))

// --- Shared AMP fallback for this no-AMP theme ---
check('shared-amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(sharedAmpHtml, manifest).length === 0)
check('shared-amp: brand + H1 + title from Aurum',
  sharedAmpHtml.includes('<title>Brand Kamu - Apa Itu Slot777?')
  && /<h1[^>]*>Brand Kamu - Apa Itu Slot777?/.test(sharedAmpHtml)
  && sharedAmpHtml.includes('Apa itu Slot777? Yuk bersama Brand Kamu mengenali situs slot gacor hari ini'))
check('shared-amp: 0 popup markers', !/gacorPopup|popupOverlay|popup_modal|closePopup/i.test(sharedAmpHtml))
check('shared-amp: canonical URL', sharedAmpHtml.includes('https://brandkamu.id/toto-4d/'))
check('shared-amp: no amp-analytics when gtag is empty', !/<amp-analytics[\s>]/.test(sharedAmpHtml))
check('shared-amp: game grid renders six cards from the template thumbnails',
  (sharedAmpHtml.match(/class="game-card"/g) ?? []).length === 6
  && sharedAmpHtml.includes('src="assets/Images/providers/PP/vs20swbonsup.webp"')
  && sharedAmpHtml.includes('src="assets/Images/providers/PGSOFT/PGSOFT_74.webp"')
  && !sharedAmpHtml.includes('veldrive.com'))
check('shared-amp: game alt is "<game> - <keyword> di <brand>"',
  sharedAmpHtml.includes('alt="Sweet Bonanza Super Scatter - toto 4d di Brand Kamu"')
  && sharedAmpHtml.includes('alt="Mahjong Ways 2 - toto 4d di Brand Kamu"'))
check('shared-amp: hero alt carries the keyword',
  sharedAmpHtml.includes('alt="Banner Brand Kamu - toto 4d"'))
// AMP hero uses the popup banner (square), not the wide main banner.
const ampHeroState = { ...pageState, hero_image_url: 'hero-wide.jpg', popup_banner_image_url: 'popup-square.jpg' }
const ampHeroHtml = buildSharedAmp(sharedAmp, manifest, ampHeroState, settings)
check('shared-amp: hero uses the popup banner (square), not the main banner',
  ampHeroHtml.includes('<amp-img src="assets/popup-square.jpg"')
  && ampHeroHtml.includes('<meta property="og:image" content="assets/popup-square.jpg">')
  && !ampHeroHtml.includes('hero-wide.jpg')
  && !ampHeroHtml.includes('{{amp_hero_image_url}}'))
check('manifest: main banner field is labeled 1920/613',
  manifest.fields.some(f => f.key === 'hero_image_url' && f.label === 'Gambar banner utama (1920/613)' && f.hint === 'Banner utama 1920/613.'))
check('shared-amp: article opens with the description paragraph',
  sharedAmpHtml.includes('<p class="lpgen-desc">') && sharedAmpHtml.includes('Yuk bersama Brand Kamu mengenali'))
check('shared-amp: description paragraph keeps the meta description',
  sharedAmpHtml.includes('<p>Apa itu Slot777? Yuk bersama Brand Kamu mengenali situs slot gacor hari ini'))

// --- ZIP export for Aurum (shared AMP as the theme AMP) ---
const testPages = [{ slug: 'toto-4d', brand: 'Brand Kamu', state: pageState }]
const zipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: ['bhaZK7P.png'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const zip = await JSZip.loadAsync(await zipResult.blob.arrayBuffer())
const zipFiles = Object.keys(zip.files)
check('zip: outputs/ structure (page + shared AMP + sitemaps + htaccess)',
  zipFiles.includes('outputs/toto-4d/index.html')
  && zipFiles.includes('outputs/toto-4d/amp/index.html')
  && zipFiles.includes('outputs/toto-4d/sitemap.xml')
  && zipFiles.includes('outputs/sitemap.xml')
  && zipFiles.includes('outputs/.htaccess')
  && zipFiles.includes('outputs/assets/bhaZK7P.png'), `${zipFiles.length} files`)
const zipAmp = await zip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP file is the shared template with Aurum content',
  zipAmp.includes('Brand Kamu - Apa Itu Slot777?') && !zipAmp.includes('{{brand}}'))

// --- Full ZIP with the real asset list ---
const fullAssetFiles = JSON.parse(readFileSync(`${root}public/themes/aurum/assets.json`, 'utf8'))
const fullZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: fullAssetFiles,
  fetchAsset: async (relPath) => {
    try {
      const b = readFileSync(`${root}themes/aurum/assets/${relPath}`)
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
    } catch { return null }
  }
})
const fullZip = await JSZip.loadAsync(await fullZipResult.blob.arrayBuffer())
const fullZipFiles = Object.keys(fullZip.files)
check('zip: banner + logo + favicon bundled',
  fullZipFiles.includes('outputs/assets/bhaZK7P.png')
  && fullZipFiles.includes('outputs/assets/logo.gif')
  && fullZipFiles.includes('outputs/assets/favicon.png'))
check('zip: theme CSS/JS bundled',
  fullZipFiles.includes('outputs/assets/desktop.css')
  && fullZipFiles.includes('outputs/assets/desktop.js')
  && fullZipFiles.includes('outputs/assets/home-desktop.js'))
const fullZipAmp = await fullZip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP in the ZIP references the local game thumbnails',
  fullZipAmp.includes('vs20swbonsup.webp') && fullZipAmp.includes('PGSOFT_74.webp')
  && !fullZipAmp.includes('veldrive.com'))
console.log(`INFO  zip: full Aurum ZIP is ${(await fullZipResult.blob.arrayBuffer()).byteLength} bytes, ${fullZipFiles.length} entries`)

// --- Write built files for the browser checks ---
writeFileSync(`${outDir}/aurum-page.html`, html)
writeFileSync(`${outDir}/aurum-bot.html`, botHtml)
writeFileSync(`${outDir}/aurum-shared-amp.html`, sharedAmpHtml)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/aurum/assets`, assetsLink, 'dir')
}
console.log(`\nBuilt files: ${outDir}/aurum-page.html (${html.length} bytes), ${outDir}/aurum-bot.html (${botHtml.length} bytes)`)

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
  await page.goto(`file://${outDir}/aurum-page.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)

  const popupState = () => page.evaluate(() => {
    const el = document.getElementById('popup_modal')
    if (!el) {
      return { exists: false }
    }
    const cs = getComputedStyle(el)
    return { exists: true, display: cs.display, hasIn: el.classList.contains('in') }
  })
  const state0 = await popupState()
  check('browser: popup_modal visible on load', state0.exists && (state0.display === 'block' || state0.hasIn), JSON.stringify(state0))
  await page.screenshot({ path: `${outDir}/shot-built-popup.png` })

  // No X button exists, so there is nothing to close it with — it stays open.
  const hasX = await page.evaluate(() => !!document.querySelector('#popup_modal .lpgen-popup-close'))
  const afterX = await popupState()
  check('browser: popup has no X button and stays open', !hasX && (afterX.display === 'block' || afterX.hasIn), JSON.stringify({ hasX, ...afterX }))

  // Escape must NOT close it (re-show first via the message channel).
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(900)
  const state1 = await popupState()
  check('browser: popup re-shows via message', state1.display === 'block' || state1.hasIn, JSON.stringify(state1))
  await page.keyboard.press('Escape')
  await sleep(900)
  const afterEsc = await popupState()
  check('browser: popup stays open via Escape', afterEsc.display === 'block' || afterEsc.hasIn, JSON.stringify(afterEsc))

  // Banner image renders (the popup banner is the hero image).
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(900)
  const banner = await page.evaluate(() => {
    const img = document.querySelector('#popup_modal .lpgen-promo-banner')
    return img ? { src: img.getAttribute('src'), w: img.naturalWidth, h: img.naturalHeight } : null
  })
  check('browser: popup banner image loads', !!banner && banner.w > 0 && banner.src.includes('placeholder-phone.jpg'), JSON.stringify(banner))

  // Page renders the brand title and the jackpot span.
  const dom = await page.evaluate(() => ({
    title: document.title,
    jackpot: !!document.getElementById('progressive_jackpot'),
    gameItems: document.querySelectorAll('.game-item').length,
    providerTabs: document.querySelectorAll('#popular_providers li').length
  }))
  check('browser: page renders brand title + jackpot + games',
    dom.title.startsWith('Brand Kamu') && dom.jackpot && dom.gameItems > 100 && dom.providerTabs > 20,
    JSON.stringify(dom))
  await page.evaluate(() => window.closePopup())
  await sleep(700)
  await page.screenshot({ path: `${outDir}/shot-built-page.png` })

  // BOT render.
  const botPage = await browser.newPage()
  await botPage.setViewport({ width: 1280, height: 900 })
  await botPage.goto(`file://${outDir}/aurum-bot.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(800)
  const botDom = await botPage.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popup_modal, #gacorPopup, #popupOverlay').length,
    scripts: document.querySelectorAll('script').length,
    games: document.querySelectorAll('#permainan figure').length
  }))
  check('browser: BOT renders brand + H1, no popup, no scripts, 6 games',
    botDom.title.startsWith('Brand Kamu') && botDom.h1.includes('Brand Kamu') && botDom.popup === 0 && botDom.scripts === 0 && botDom.games === 6,
    JSON.stringify(botDom))
  await botPage.screenshot({ path: `${outDir}/shot-built-bot.png` })

  // Shared AMP render (boilerplate hides body up to 8s when the CDN runtime is unreachable).
  const ampPage = await browser.newPage()
  await ampPage.setViewport({ width: 1280, height: 900 })
  await ampPage.goto(`file://${outDir}/aurum-shared-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(10500)
  const ampDom = await ampPage.evaluate(() => ({
    visible: getComputedStyle(document.body).visibility === 'visible',
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popup_modal, #gacorPopup, #popupOverlay').length,
    gameCards: document.querySelectorAll('.game-card').length
  }))
  check('browser: shared AMP renders Aurum brand + H1, no popup, 6 game cards',
    ampDom.visible && ampDom.title.startsWith('Brand Kamu') && ampDom.h1.includes('Brand Kamu') && ampDom.popup === 0 && ampDom.gameCards === 6,
    JSON.stringify(ampDom))
  await ampPage.screenshot({ path: `${outDir}/shot-built-shared-amp.png` })
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
