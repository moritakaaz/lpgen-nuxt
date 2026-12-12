/**
 * Verify the Garnet theme build: imports the REAL builder
 * (app/utils/buildTheme.ts) via Node type-stripping, builds the human HTML
 * and BOT with the default preview values, builds the shared AMP fallback
 * for this no-AMP theme, then renders the built files in sandboxed Chromium
 * via file:// with local assets.
 *
 * The source download (Redbubble-shell cloaked LP) had no popup and no AMP
 * version. The popup is built from the template own elements and the shared
 * AMP fallback covers the AMP version.
 *
 * Usage: node scripts/verify-garnet.mjs
 * Writes: .verify/garnet/*.html + screenshots.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, buildSharedAmp, findUnresolvedManifestTokens, applyBrand } from '../app/utils/buildTheme.ts'
import { spinTextSeeded, slugKeyword } from '../app/utils/copyPool.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/garnet`
mkdirSync(outDir, { recursive: true })

const manifest = JSON.parse(readFileSync(`${root}themes/garnet/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/garnet/template.html`, 'utf8')
const bot = readFileSync(`${root}themes/garnet/bot.html`, 'utf8')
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
const count = (text, needle) => text.split(needle).length - 1

// --- Static checks on the built human HTML ---
const leaks = ['AGENTOTO88', 'agentoto88', 'sushitraintulsaok', 'our-menu', 'iheartfries',
  'GTM-9R9D', 'datadog', 'extJs', 'gambar-dg', 'b-cdn.net', 'dontTrackWebPasswords']
const leakHits = leaks.filter(w => html.toLowerCase().includes(w.toLowerCase()))
check('html: 0 brand/domain/artifact leaks', leakHits.length === 0, leakHits.join(', ') || 'none found')
console.log('INFO  html: Redbubble shell identity kept 1:1 (og:site_name, twitter:site, footer copyright, mask-icon, manifest)')
check('html: 0 unresolved manifest tokens', findUnresolvedManifestTokens(html, manifest).length === 0)
check('html: canonical URL', html.includes('https://brandkamu.id/toto-4d/'))
check('html: hero resolves to placeholder asset', html.includes('assets/placeholder-phone.jpg'))
check('html: logo resolves to asset', html.includes('assets/logo.webp'))
check('html: favicon resolves to asset', html.includes('assets/favicon.webp'))
check('html: no {{asset_base}} left', !html.includes('{{asset_base}}'))
check('html: no {brand} or {{brand}} left', !html.includes('{brand}') && !html.includes('{{brand}}'))

// Custom logo and favicon URLs must drive the header logo and favicon links.
const customState = { ...pageState, logo_image_url: 'https://cdn.example/logo-baja.png', favicon: 'https://cdn.example/favicon-baja.ico' }
const htmlCustom = buildTheme(template, manifest, customState, settings)
check('html: custom logo drives header logo', htmlCustom.includes('https://cdn.example/logo-baja.png'))
check('html: custom logo leaves no hardcoded logo', !htmlCustom.includes('assets/logo.webp'))
check('html: custom favicon drives favicon links', count(htmlCustom, 'https://cdn.example/favicon-baja.ico') >= 10)
check('html: custom favicon leaves no hardcoded favicon', !htmlCustom.includes('assets/favicon.webp'))

const keyword = slugKeyword(settings.slug)
const spunField = (key, seed) => applyBrand(spinTextSeeded(String(pageState[key]), seed, keyword), 'Brand Kamu')
const spunTitle = spunField('title', `${settings.slug}:title`)
const spunMeta = spunField('meta_description', `${settings.slug}:longDesc`)
check('html: title uses the brand and template copy',
  html.includes('<title data-next-head="">Brand Kamu ❄️ Link Situs Slot Gacor'))
check('html: title and H1 render identically (spinGroup title)',
  html.includes(`<title data-next-head="">${spunTitle}</title>`) && count(html, spunTitle) >= 3)
check('html: meta description uses the brand and template copy',
  html.includes('Brand Kamu menyediakan link situs slot gacor') && html.includes(spunMeta))
check('html: OG title and JSON-LD headline follow the title',
  count(html, spunTitle) >= 5)
check('html: JSON-LD descriptions follow the meta description',
  count(html, spunMeta) >= 3)

// Manifest shape and spin groups.
const fieldByKey = key => manifest.fields.find(field => field.key === key)
check('manifest: 56 fields', manifest.fields.length === 56, `${manifest.fields.length} fields`)
check('manifest: name/slug/popup config',
  manifest.name === 'Garnet' && manifest.slug === 'garnet'
  && manifest.popup?.type === 'overlay' && manifest.popup?.id === 'popupOverlay'
  && manifest.popup?.close_function === 'closePopup' && manifest.popup?.show_delay_ms === 12)
check('manifest: title + h1 share spinGroup title',
  fieldByKey('title')?.spinGroup === 'title' && fieldByKey('h1')?.spinGroup === 'title')
check('manifest: meta_description spins as longDesc',
  fieldByKey('meta_description')?.spinGroup === 'longDesc')
check('manifest: FAQ Q+A pairs share spinGroups',
  [1, 2, 3, 4, 5, 6].every(n => fieldByKey(`faq_q${n}`)?.spinGroup === `faq-${n}`
    && fieldByKey(`faq_a${n}`)?.spinGroup === `faq-${n}`))
check('manifest: amp_accent select with 7 presets, default Merah',
  fieldByKey('amp_accent')?.type === 'select' && fieldByKey('amp_accent')?.default === '#ff174b'
  && (fieldByKey('amp_accent')?.options ?? []).length === 7)
check('manifest: amp_game fields default to the template hero image',
  [1, 2, 3, 4, 5, 6].every(n => fieldByKey(`amp_game${n}_image`)?.default === 'linkslotgacortoto4dunggulanhariini.webp'))
check('manifest: hero default is the phone placeholder',
  fieldByKey('hero_image_url')?.default === 'placeholder-phone.jpg'
  && manifest.hero?.default === 'linkslotgacortoto4dunggulanhariini.webp')

// Tokenised copy: tokens in the template, originals only in the manifest.
const copyTokens = ['{{art_p1}}', '{{art_p2}}', '{{art_p3}}', '{{art_p4}}', '{{art_p5}}',
  '{{b_offer_title}}', '{{b_offer1}}', '{{b_offer5}}', '{{b_review_title}}', '{{b_review_note}}',
  '{{review1}}', '{{review6}}', '{{faq_title}}', '{{faq_q1}}', '{{faq_a6}}', '{{h1}}']
check('template: article/offer/review/FAQ copy is tokenised',
  copyTokens.every(token => template.includes(token)))
check('template: hardcoded copy originals are gone',
  !template.includes('Menang Berapapun Dibayar Lunas Tanpa Kendala')
  && !template.includes('Apa itu Slot Gacor?')
  && !template.includes('situs ini sangat bagus'))
const spunArt = key => spunField(key, `${settings.slug}:${key}`)
  .split('{{canonical_url}}').join('https://brandkamu.id/toto-4d/')
check('html: article paragraphs render spun',
  html.includes(spunArt('art_p1')) && html.includes(spunArt('art_p5')))
check('html: keunggulan bullets render spun',
  html.includes(spunField('b_offer1', `${settings.slug}:b_offer1`))
  && html.includes(spunField('b_offer5', `${settings.slug}:b_offer5`)))
check('html: review bodies render in JSON-LD and visible cards',
  count(html, spunField('review1', `${settings.slug}:review1`)) >= 2)
check('html: FAQ renders in JSON-LD and visible section',
  count(html, spunField('faq_q1', `${settings.slug}:faq-1`)) >= 2
  && count(html, spunField('faq_a1', `${settings.slug}:faq-1`)) >= 2)
check('html: review authors and ratings stay fixed 1:1',
  html.includes('Adit Maulana') && html.includes('Bagas Nugroho')
  && html.includes('4.99 (1949 reviews)'))

check('html: login/daftar buttons use the placeholder URLs',
  count(html, 'href="https://example.com/login"') >= 3
  && count(html, 'href="https://example.com/daftar"') >= 3)
check('html: LOGIN/DAFTAR labels from the template',
  count(html, '>LOGIN<') >= 3 && count(html, '>DAFTAR<') >= 3)
check('html: GTM gone, gtag snippet uses the field',
  !html.includes('GTM-') && html.includes('gtag/js?id=') && html.includes('gtag(\'config\', \'\')'))
check('html: no google-site-verification from the source site',
  !html.includes('google-site-verification'))

// Popup: added from the template own elements (none in the source).
check('html: exactly one popupOverlay', count(html, 'id="popupOverlay"') === 1)
check('html: popup has round X close button',
  html.includes('class="garnet-popup-close"') && html.includes('aria-label="Tutup popup"'))
check('html: popup wiring present (postMessage show/hide + closed report)',
  html.includes('window.addEventListener(\'message\'') && html.includes('event.data.type !== \'lpgen-popup\'')
  && html.includes('action: \'closed\''))
check('html: popup closes on Escape and backdrop click',
  html.includes('event.key === \'Escape\'') && html.includes('event.target === this'))
check('html: popup backdrop is dim, not pitch black',
  html.includes('background: rgba(0, 0, 0, 0.55)'))
check('html: popup banner is the hero image with keyword alt',
  html.includes('src="assets/placeholder-phone.jpg" alt="Banner Brand Kamu - toto 4d"'))
check('html: popup title is the H1', count(html, spunTitle) >= 4)
check('html: popup buttons use placeholder URLs and labels',
  html.includes('class="garnet-popup-login"') && html.includes('class="garnet-popup-register"'))
check('html: popup shows after 12ms', html.includes('scheduleGarnetPopup') && html.includes('}, 12);'))

// Local assets referenced by the built page must exist in the theme.
const htmlAssets = [...new Set([...html.matchAll(/(?:src|href)="assets\/+([A-Za-z0-9._%/-]+)"/g)].map(m => m[1]))]
const missingAssets = htmlAssets.filter(f => !existsSync(`${root}themes/garnet/assets/${decodeURIComponent(f)}`))
console.log(`INFO  html: local assets referenced (${htmlAssets.length}), missing (${missingAssets.length}): ${missingAssets.join(', ') || 'none'}`)
check('html: all local assets exist', missingAssets.length === 0, missingAssets.join(', '))
console.log(`INFO  html: polyfills chunk hotlinked (missing from download): ${html.includes('polyfills-42372ed130431b0a.js')}`)
console.log(`INFO  html: heart-outline.svg hotlinked x${count(html, 'heart-outline.81b9be51.svg')} (missing from download)`)
console.log(`INFO  html: Cloudflare beacon tags kept, hotlinked versions x${count(html, 'static.cloudflareinsights.com')}`)

// --- Static checks on the built BOT ---
check('bot: title/H1/brand present',
  botHtml.includes('<title>Brand Kamu ❄️ Link Situs Slot Gacor')
  && botHtml.includes('<h1>Brand Kamu ❄️ Link Situs Slot Gacor'))
check('bot: 0 popup markers', !/gacorPopup|popupOverlay|popup_modal|closePopup/i.test(botHtml))
check('bot: no scripts or redirects', !/<script/i.test(botHtml) && !/location\.href|window\.location|http-equiv="refresh"/i.test(botHtml))
check('bot: no gtag', !/gtag|googletagmanager/i.test(botHtml))
check('bot: has rel="amphtml"', botHtml.includes('rel="amphtml"') && botHtml.includes('https://brandkamu.id/toto-4d/amp/'))
check('bot: meta lpgen-variant="bot"', botHtml.includes('name="lpgen-variant" content="bot"'))
check('bot: 0 unresolved manifest tokens', findUnresolvedManifestTokens(botHtml, manifest).length === 0)
check('bot: red accent from the template', botHtml.includes('#ff0000') && !botHtml.includes('#e75480') && !botHtml.includes('#b8860b'))
const offerSection = botHtml.match(/<section id="pilihan">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: offers section renders the keunggulan bullets',
  botHtml.includes('id="pilihan"')
  && offerSection.includes(spunField('b_offer_title', `${settings.slug}:b_offer_title`))
  && offerSection.includes(spunField('b_offer1', `${settings.slug}:b_offer1`)))
const faqSection = botHtml.match(/<section id="faq">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: FAQ section renders 6 Q+A pairs',
  botHtml.includes('id="faq"') && (faqSection.match(/<h3>/g) ?? []).length === 6
  && faqSection.includes(spunField('faq_q1', `${settings.slug}:faq-1`)))
const gamesSection = botHtml.match(/<section id="permainan">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: games section renders 6 cards with the hero image',
  botHtml.includes('id="permainan"') && (gamesSection.match(/<figure>/g) ?? []).length === 6
  && gamesSection.includes('assets/linkslotgacortoto4dunggulanhariini.webp'))

// --- Shared AMP fallback for this no-AMP theme ---
check('shared-amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(sharedAmpHtml, manifest).length === 0)
check('shared-amp: brand + H1 + title + meta from Garnet',
  sharedAmpHtml.includes('<title>Brand Kamu ❄️ Link Situs Slot Gacor')
  && /<h1[^>]*>Brand Kamu ❄️ Link Situs Slot Gacor/.test(sharedAmpHtml)
  && sharedAmpHtml.includes('Brand Kamu menyediakan link situs slot gacor'))
check('shared-amp: 0 popup markers', !/gacorPopup|popupOverlay|popup_modal|closePopup/i.test(sharedAmpHtml))
check('shared-amp: canonical URL', sharedAmpHtml.includes('https://brandkamu.id/toto-4d/'))
check('shared-amp: no amp-analytics when gtag is empty', !/<amp-analytics[\s>]/.test(sharedAmpHtml))
check('shared-amp: game grid renders six cards from the hero image',
  (sharedAmpHtml.match(/class="game-card"/g) ?? []).length === 6
  && count(sharedAmpHtml, 'src="assets/linkslotgacortoto4dunggulanhariini.webp"') === 6
  && !sharedAmpHtml.includes('veldrive.com'))
check('shared-amp: game alt is "Game N - <keyword> di <brand>"',
  sharedAmpHtml.includes('alt="Game 1 - toto 4d di Brand Kamu"')
  && sharedAmpHtml.includes('alt="Game 6 - toto 4d di Brand Kamu"'))
check('shared-amp: hero is the hero image with keyword alt',
  sharedAmpHtml.includes('src="assets/placeholder-phone.jpg"')
  && sharedAmpHtml.includes('alt="Banner Brand Kamu - toto 4d"'))
check('shared-amp: article opens with the description paragraph',
  sharedAmpHtml.includes('<p class="lpgen-desc">') && sharedAmpHtml.includes('hadir sebagai link situs slot gacor'))
check('shared-amp: description paragraph keeps the meta description',
  sharedAmpHtml.includes('Brand Kamu menyediakan link situs slot gacor'))

// --- ZIP export for Garnet (shared AMP as the theme AMP) ---
const testPages = [{ slug: 'toto-4d', brand: 'Brand Kamu', state: pageState }]
const zipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: ['style1.css'],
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
  && zipFiles.includes('outputs/assets/style1.css'), `${zipFiles.length} files`)
const zipAmp = await zip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP file is the shared template with Garnet content',
  zipAmp.includes('Brand Kamu ❄️ Link Situs Slot Gacor') && !zipAmp.includes('{{brand}}'))

// --- Full ZIP with the real asset list ---
const fullAssetFiles = JSON.parse(readFileSync(`${root}public/themes/garnet/assets.json`, 'utf8'))
const fullZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: fullAssetFiles,
  fetchAsset: async (relPath) => {
    try {
      const b = readFileSync(`${root}themes/garnet/assets/${relPath}`)
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
    } catch { return null }
  }
})
const fullZip = await JSZip.loadAsync(await fullZipResult.blob.arrayBuffer())
const fullZipFiles = Object.keys(fullZip.files)
check('zip: hero + logo + favicon bundled',
  fullZipFiles.includes('outputs/assets/linkslotgacortoto4dunggulanhariini.webp')
  && fullZipFiles.includes('outputs/assets/logo.webp')
  && fullZipFiles.includes('outputs/assets/favicon.webp')
  && fullZipFiles.includes('outputs/assets/placeholder-phone.jpg'))
check('zip: theme CSS and chunks bundled',
  fullZipFiles.includes('outputs/assets/style1.css')
  && fullZipFiles.includes('outputs/assets/style4.css')
  && fullZipFiles.some(f => f.startsWith('outputs/assets/chunks/')))
const fullZipAmp = await fullZip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP in the ZIP references the local game image',
  fullZipAmp.includes('linkslotgacortoto4dunggulanhariini.webp') && !fullZipAmp.includes('veldrive.com'))
console.log(`INFO  zip: full Garnet ZIP is ${(await fullZipResult.blob.arrayBuffer()).byteLength} bytes, ${fullZipFiles.length} entries`)

// --- Write built files for the browser checks ---
writeFileSync(`${outDir}/garnet-page.html`, html)
writeFileSync(`${outDir}/garnet-bot.html`, botHtml)
writeFileSync(`${outDir}/garnet-shared-amp.html`, sharedAmpHtml)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/garnet/assets`, assetsLink, 'dir')
}
console.log(`\nBuilt files: ${outDir}/garnet-page.html (${html.length} bytes), ${outDir}/garnet-bot.html (${botHtml.length} bytes)`)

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
  await page.goto(`file://${outDir}/garnet-page.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)

  const popupState = () => page.evaluate(() => {
    const el = document.getElementById('popupOverlay')
    if (!el) {
      return { exists: false }
    }
    const cs = getComputedStyle(el)
    return { exists: true, display: cs.display, opacity: cs.opacity, visibility: cs.visibility }
  })
  const isOpen = state => state.exists && state.display !== 'none' && Number(state.opacity) > 0.5
  const state0 = await popupState()
  check('browser: popup visible on load', isOpen(state0), JSON.stringify(state0))
  await page.screenshot({ path: `${outDir}/shot-built-popup.png` })

  const banner = await page.evaluate(() => {
    const img = document.querySelector('#popupOverlay .garnet-popup-banner')
    return img ? { src: img.getAttribute('src'), w: img.naturalWidth, h: img.naturalHeight } : null
  })
  check('browser: popup banner image loads', !!banner && banner.w > 0 && banner.src.includes('placeholder-phone.jpg'), JSON.stringify(banner))

  // X button closes it.
  await page.click('#popupOverlay .garnet-popup-close')
  await sleep(700)
  const afterX = await popupState()
  check('browser: X button closes the popup', !isOpen(afterX), JSON.stringify(afterX))

  // Editor preview channel re-shows it, Escape closes it.
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(700)
  const state1 = await popupState()
  check('browser: popup re-shows via message', isOpen(state1), JSON.stringify(state1))
  await page.keyboard.press('Escape')
  await sleep(700)
  const afterEsc = await popupState()
  check('browser: Escape closes the popup', !isOpen(afterEsc), JSON.stringify(afterEsc))

  // Backdrop click closes it.
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(700)
  await page.mouse.click(30, 30)
  await sleep(700)
  const afterBackdrop = await popupState()
  check('browser: backdrop click closes the popup', !isOpen(afterBackdrop), JSON.stringify(afterBackdrop))

  // Page renders brand title, H1, article, FAQ, and reviews.
  const dom = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    bodyHasFaq: document.body.textContent.includes('Slot Gacor'),
    bodyHasReview: document.body.textContent.includes('Adit Maulana'),
    stickyFooter: !!document.querySelector('.mobile-sticky-footer')
  }))
  check('browser: page renders brand title + H1 + FAQ + reviews',
    dom.title.startsWith('Brand Kamu') && dom.h1.includes('Brand Kamu') && dom.bodyHasFaq && dom.bodyHasReview,
    JSON.stringify(dom))
  await page.screenshot({ path: `${outDir}/shot-built-page.png` })

  // BOT render.
  const botPage = await browser.newPage()
  await botPage.setViewport({ width: 1280, height: 900 })
  await botPage.goto(`file://${outDir}/garnet-bot.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(800)
  const botDom = await botPage.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popup_modal, #gacorPopup, #popupOverlay').length,
    scripts: document.querySelectorAll('script').length,
    games: document.querySelectorAll('#permainan figure').length,
    faq: document.querySelectorAll('#faq h3').length
  }))
  check('browser: BOT renders brand + H1, no popup, no scripts, 6 games, 6 FAQ',
    botDom.title.startsWith('Brand Kamu') && botDom.h1.includes('Brand Kamu') && botDom.popup === 0
    && botDom.scripts === 0 && botDom.games === 6 && botDom.faq === 6,
    JSON.stringify(botDom))
  await botPage.screenshot({ path: `${outDir}/shot-built-bot.png` })

  // Shared AMP render (boilerplate hides body up to 8s when the CDN runtime is unreachable).
  const ampPage = await browser.newPage()
  await ampPage.setViewport({ width: 1280, height: 900 })
  await ampPage.goto(`file://${outDir}/garnet-shared-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(10500)
  const ampDom = await ampPage.evaluate(() => ({
    visible: getComputedStyle(document.body).visibility === 'visible',
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popup_modal, #gacorPopup, #popupOverlay').length,
    gameCards: document.querySelectorAll('.game-card').length
  }))
  check('browser: shared AMP renders Garnet brand + H1, no popup, 6 game cards',
    ampDom.visible && ampDom.title.startsWith('Brand Kamu') && ampDom.h1.includes('Brand Kamu')
    && ampDom.popup === 0 && ampDom.gameCards === 6,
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
