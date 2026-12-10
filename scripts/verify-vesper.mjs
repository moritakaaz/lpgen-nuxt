/**
 * Verify the Vesper theme build: imports the REAL builder
 * (app/utils/buildTheme.ts) via Node type-stripping, builds the human HTML
 * and BOT with the default preview values, builds the shared AMP fallback
 * for this no-AMP theme, then renders the built files in sandboxed Chromium
 * via file:// with local assets.
 *
 * Usage: node scripts/verify-vesper.mjs
 * Writes: .verify/vesper/*.html + screenshots.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme, buildSharedAmp, findUnresolvedManifestTokens, applyBrand } from '../app/utils/buildTheme.ts'
import { spinTextSeeded, slugKeyword } from '../app/utils/copyPool.ts'
import { buildBot } from '../app/utils/buildBot.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/vesper`
mkdirSync(outDir, { recursive: true })

const manifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/vesper/template.html`, 'utf8')
const bot = readFileSync(`${root}themes/vesper/bot.html`, 'utf8')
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
const leaks = ['RUMAH TOTO SLOT', 'SRIWIJAYATOTO', 'SULTANSLOT', 'HANDOYO69', 'G-404GXE7LR3',
  'universitydiagnostic', 'cactuar.xyz', 'valefor.vip', 'ttfootmassage']
const leakHits = leaks.filter(w => html.toLowerCase().includes(w.toLowerCase()))
check('html: 0 brand leaks', leakHits.length === 0, leakHits.join(', ') || 'none found')
check('html: 0 unresolved manifest tokens', findUnresolvedManifestTokens(html, manifest).length === 0)
check('html: canonical URL', html.includes('https://brandkamu.id/toto-4d/'))
check('html: hero resolves to asset', html.includes('assets/placeholder-phone.jpg'))
check('html: logo resolves to asset', html.includes('assets/logo-rumahtoto.webp'))
check('html: favicon resolves to asset', html.includes('assets/favicon-rumahtoto.ico'))

// Custom logo and favicon URLs must drive the header logo, JSON-LD logo,
// footer logo, and favicon link. The template used to hardcode the file
// names, so changing the Gambar fields did nothing.
const customState = { ...pageState, logo_image_url: 'https://cdn.example/logo-baja.png', favicon: 'https://cdn.example/favicon-baja.ico' }
const htmlCustom = buildTheme(template, manifest, customState, settings)
check('html: custom logo drives header logo', htmlCustom.includes('<img src="https://cdn.example/logo-baja.png"'))
check('html: custom logo drives JSON-LD logo', htmlCustom.includes('"logo": "https://cdn.example/logo-baja.png"'))
check('html: custom favicon drives favicon link', htmlCustom.includes('<link rel="icon" type="image/x-icon" href="https://cdn.example/favicon-baja.ico">'))
check('html: custom logo leaves no hardcoded logo', !htmlCustom.includes('logo-rumahtoto.webp'))
check('html: custom favicon leaves no hardcoded favicon', !htmlCustom.includes('favicon-rumahtoto.ico'))
check('html: title/H1 use the brand', html.includes('<title>Brand Kamu 🏆 Univer Situs Toto Slot Gacor')
&& html.includes('>Brand Kamu 🏆 Univer Situs Toto Slot Gacor'))
check('html: meta description uses the brand',
  html.includes('Brand Kamu adalah situs toto slot yang menyediakan link slot gacor hari ini'))
// FAQ title, questions, and answers spin per page from the manifest
// defaults, so the expected text comes from the real seeded spin.
const keyword = slugKeyword(settings.slug)
const spunField = (key, seed) => applyBrand(spinTextSeeded(String(pageState[key]), seed, keyword), 'Brand Kamu')
const spunFaqTitle = spunField('faq_title', `${settings.slug}:faq_title`)
const spunFaqQ1 = spunField('faq_q1', `${settings.slug}:faq-1`)
const spunFaqA1 = spunField('faq_a1', `${settings.slug}:faq-1`)
const spunFaqQ7 = spunField('faq_q7', `${settings.slug}:faq-7`)
const spunFaqA7 = spunField('faq_a7', `${settings.slug}:faq-7`)
check('html: FAQ title + questions spin per page',
  html.includes(spunFaqTitle) && html.includes(spunFaqQ1) && html.includes(spunFaqQ7))
check('html: FAQ answers spin per page',
  html.includes(spunFaqA1) && html.includes(spunFaqA7))
// Title and H1 share spinGroup title, so they render identically.
const spunTitle = spunField('title', `${settings.slug}:title`)
check('html: title and H1 render identically',
  html.includes(`<title>${spunTitle}</title>`) && (html.split(spunTitle).length - 1) >= 2)
// Article paragraphs and review quotes are manifest fields now.
const fieldByKey = key => manifest.fields.find(field => field.key === key)
check('manifest: 48 fields (39 + 3 article + 6 reviews)',
  manifest.fields.length === 48, `${manifest.fields.length} fields`)
check('manifest: title + h1 share spinGroup title',
  fieldByKey('title')?.spinGroup === 'title' && fieldByKey('h1')?.spinGroup === 'title')
check('manifest: meta_description spins as longDesc',
  fieldByKey('meta_description')?.spinGroup === 'longDesc')
check('manifest: FAQ pairs share one spinGroup each',
  [1, 2, 3, 4, 5, 6, 7].every(n => fieldByKey(`faq_q${n}`)?.spinGroup === `faq-${n}`
    && fieldByKey(`faq_a${n}`)?.spinGroup === `faq-${n}`))
check('manifest: article + review fields are textarea tokens',
  [1, 2, 3].every(n => fieldByKey(`art_p${n}`)?.type === 'textarea' && fieldByKey(`art_p${n}`)?.token === `{{art_p${n}}}`)
  && [1, 2, 3, 4, 5, 6].every(n => fieldByKey(`review${n}`)?.type === 'textarea' && fieldByKey(`review${n}`)?.token === `{{review${n}}}`))
check('template: og:description is the meta description token',
  template.includes('<meta property="og:description" content="{{meta_description}}">'))
check('template: article paragraphs and reviews are tokens, hardcode gone',
  template.includes('{{art_p1}}') && template.includes('{{art_p2}}') && template.includes('{{art_p3}}')
  && template.includes('{{review1}}') && template.includes('{{review6}}')
  && !template.includes('Menariknya, koleksi') && !template.includes('merupakan kombinasi kata kunci'))
const spunArt1 = spunField('art_p1', `${settings.slug}:art_p1`)
  .split('{{canonical_url}}').join('https://brandkamu.id/toto-4d/')
check('html: article paragraph spins per page', html.includes(spunArt1))
check('html: review quote spins per page',
  html.includes(spunField('review1', `${settings.slug}:review1`)))
check('html: exactly one popupOverlay, no gacorPopup',
  (html.match(/id="popupOverlay"/g) ?? []).length === 1 && !html.includes('id="gacorPopup"'))
check('html: popup wiring present (lpgen-popup + Escape + closed report)',
  html.includes('window.addEventListener(\'message\'') && html.includes('event.data.type !== \'lpgen-popup\'')
  && html.includes('event.key === \'Escape\'') && html.includes('action: \'closed\''))
check('html: popup banner is the hero image',
  html.includes('src="assets/placeholder-phone.jpg" alt="Banner Brand Kamu - toto 4d" class="popup-image"'))
check('html: popup buttons use the placeholder URLs',
  html.includes('https://example.com/login') && html.includes('https://example.com/daftar'))
check('html: gtag id is empty (original ID gone)', !html.includes('G-404GXE7LR3')
&& html.includes('gtag/js?id=') && html.includes('gtag(\'config\', \'\')'))
check('html: JSON-LD uses brand + canonical, no source domain',
  html.includes('"name": "Brand Kamu"') && !html.includes('universitydiagnostic.com'))
const htmlAssets = [...new Set([...html.matchAll(/assets\/+([A-Za-z0-9._()-]+)/g)].map(m => m[1]))]
// A trailing ')' may be the CSS url() closer rather than part of the name.
const missingAssets = htmlAssets.filter(f => !existsSync(`${root}themes/vesper/assets/${f}`)
  && !existsSync(`${root}themes/vesper/assets/${f.replace(/\)+$/, '')}`))
console.log(`INFO  html: local assets referenced (${htmlAssets.length}), missing (${missingAssets.length}): ${missingAssets.join(', ') || 'none'}`)
check('html: all local assets exist', missingAssets.length === 0, missingAssets.join(', '))
check('html: no {{asset_base}} left', !html.includes('{{asset_base}}'))

// --- Static checks on the built BOT ---
check('bot: title/H1/brand present',
  botHtml.includes('<title>Brand Kamu 🏆 Univer Situs Toto Slot Gacor') && botHtml.includes('<h1>Brand Kamu 🏆')
  && botHtml.includes('Brand Kamu'))
check('bot: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(botHtml))
check('bot: no scripts or redirects', !/<script/i.test(botHtml) && !/location\.href|window\.location|http-equiv="refresh"/i.test(botHtml))
check('bot: no gtag', !/gtag|googletagmanager/i.test(botHtml))
check('bot: has rel="amphtml"', botHtml.includes('rel="amphtml"') && botHtml.includes('https://brandkamu.id/toto-4d/amp/'))
check('bot: meta lpgen-variant="bot"', botHtml.includes('name="lpgen-variant" content="bot"'))
check('bot: 0 unresolved manifest tokens', findUnresolvedManifestTokens(botHtml, manifest).length === 0)
check('bot: pink accent (not Midas gold)', botHtml.includes('#e75480') && !botHtml.includes('#b8860b'))
const faqSection = botHtml.match(/<section id="faq">([\s\S]*?)<\/section>/)?.[1] ?? ''
check('bot: FAQ section renders (title + 7 Q&A)',
  botHtml.includes('id="faq"') && botHtml.includes(spunFaqTitle)
  && (faqSection.match(/<h3>/g) ?? []).length === 7
  && faqSection.includes(spunFaqQ1)
  && faqSection.includes(spunFaqQ7)
  && faqSection.includes(spunFaqA1)
  && faqSection.includes(spunFaqA7))

// --- Shared AMP fallback for this no-AMP theme ---
check('shared-amp: 0 unresolved manifest tokens', findUnresolvedManifestTokens(sharedAmpHtml, manifest).length === 0)
check('shared-amp: brand + H1 + title from Vesper',
  sharedAmpHtml.includes('<title>Brand Kamu 🏆 Univer Situs Toto Slot Gacor')
  && /<h1[^>]*>Brand Kamu 🏆 Univer Situs Toto Slot Gacor/.test(sharedAmpHtml)
  && sharedAmpHtml.includes('Brand Kamu adalah situs toto slot yang menyediakan link slot gacor hari ini'))
check('shared-amp: 0 popup markers', !/gacorPopup|popupOverlay|closeGacorPopup/i.test(sharedAmpHtml))
check('shared-amp: canonical URL', sharedAmpHtml.includes('https://brandkamu.id/toto-4d/'))
check('shared-amp: no amp-analytics when gtag is empty', !/<amp-analytics[\s>]/.test(sharedAmpHtml))
check('shared-amp: running-text marquee with megaphone present',
  sharedAmpHtml.includes('<span class="marquee-icon">📢</span>')
  && sharedAmpHtml.includes('class="marquee"'))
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
check('assets: six game GIFs are gone from themes/vesper/assets and assets.json',
  gameGifNames.every(f => !existsSync(`${root}themes/vesper/assets/${f}`))
  && gameGifNames.every(f => !JSON.parse(readFileSync(`${root}public/themes/vesper/assets.json`, 'utf8')).includes(f)))
check('assets: daftar.gif still stored (only the six game GIFs moved to the CDN)',
  existsSync(`${root}themes/vesper/assets/daftar.gif`))
check('html: hero image alt carries the keyword',
  html.includes('alt="Banner Brand Kamu - toto 4d" class="main-image"'))
check('shared-amp: game grid renders six cards from the CDN (Vesper)',
  (sharedAmpHtml.match(/class="game-card"/g) ?? []).length === 6
  && cdnGameGifs.every(url => sharedAmpHtml.includes(`src="${url}"`))
  && gameGifNames.every(f => !sharedAmpHtml.includes(`assets/${f}`)))
check('shared-amp: game alt is "<game> - <keyword> di <brand>"',
  sharedAmpHtml.includes('alt="Zeus - toto 4d di Brand Kamu"')
  && sharedAmpHtml.includes('alt="Gatotkaca - toto 4d di Brand Kamu"'))
check('shared-amp: hero alt carries the keyword',
  sharedAmpHtml.includes('alt="Banner Brand Kamu - toto 4d"'))
// AMP hero falls back to the hero image (Vesper declares no popup banner).
const ampHeroState = { ...pageState, hero_image_url: 'vesper-hero.jpg' }
const ampHeroHtml = buildSharedAmp(sharedAmp, manifest, ampHeroState, settings)
check('shared-amp: hero falls back to the hero image (no popup banner field)',
  ampHeroHtml.includes('<amp-img src="assets/vesper-hero.jpg"')
  && ampHeroHtml.includes('<meta property="og:image" content="assets/vesper-hero.jpg">')
  && !ampHeroHtml.includes('{{amp_hero_image_url}}'))
check('shared-amp: article opens with the description paragraph',
  sharedAmpHtml.includes('<p class="lpgen-desc">') && sharedAmpHtml.includes('hadir dengan situs toto slot'))
check('shared-amp: description paragraph keeps the meta description',
  sharedAmpHtml.includes('<p>Brand Kamu adalah situs toto slot yang menyediakan link slot gacor hari ini'))
check('shared-amp: game-card hover lift + shine sweep',
  /\.game-card:focus,\s*\.game-card:hover \{[^}]*translateY\(-4px\) scale\(1\.015\)/.test(sharedAmp)
  && /\.game-card::after \{[^}]*linear-gradient\(to right, rgba\(255,255,255,0\)/.test(sharedAmp)
  && /\.game-card:hover::after/.test(sharedAmp))

// --- ZIP export for Vesper (shared AMP as the theme AMP) ---
const testPages = [{ slug: 'toto-4d', brand: 'Brand Kamu', state: pageState }]
const zipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: ['slotgacorharini-univer.png'],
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
  && zipFiles.includes('outputs/assets/slotgacorharini-univer.png'), `${zipFiles.length} files`)
const zipAmp = await zip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP file is the shared template with Vesper content',
  zipAmp.includes('Brand Kamu 🏆 Univer Situs Toto Slot Gacor') && !zipAmp.includes('{{brand}}'))

// --- Full ZIP with the real asset list: game GIFs stay on the CDN ---
const fullAssetFiles = JSON.parse(readFileSync(`${root}public/themes/vesper/assets.json`, 'utf8'))
const fullZipResult = await buildOutputsZip({
  templateHtml: template, ampHtml: sharedAmp, ampShared: true, manifest, pages: testPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: false, assetFiles: fullAssetFiles,
  fetchAsset: async (relPath) => {
    try {
      const b = readFileSync(`${root}themes/vesper/assets/${relPath}`)
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
    } catch { return null }
  }
})
const fullZip = await JSZip.loadAsync(await fullZipResult.blob.arrayBuffer())
const fullZipFiles = Object.keys(fullZip.files)
check('zip: no game GIFs bundled (CDN now)',
  gameGifNames.every(f => !fullZipFiles.includes(`outputs/assets/${f}`)))
check('zip: daftar.gif still bundled (only the six game GIFs moved to the CDN)',
  fullZipFiles.includes('outputs/assets/daftar.gif'))
const fullZipAmp = await fullZip.file('outputs/toto-4d/amp/index.html').async('string')
check('zip: AMP in the ZIP references the CDN game URLs',
  cdnGameGifs.every(url => fullZipAmp.includes(`src="${url}"`)))
console.log(`INFO  zip: full Vesper ZIP is ${(await fullZipResult.blob.arrayBuffer()).byteLength} bytes, ${fullZipFiles.length} entries`)

// --- Write built files for the browser checks ---
writeFileSync(`${outDir}/vesper-page.html`, html)
writeFileSync(`${outDir}/vesper-bot.html`, botHtml)
writeFileSync(`${outDir}/vesper-shared-amp.html`, sharedAmpHtml)
const assetsLink = `${outDir}/assets`
if (!existsSync(assetsLink)) {
  symlinkSync(`${root}themes/vesper/assets`, assetsLink, 'dir')
}
console.log(`\nBuilt files: ${outDir}/vesper-page.html (${html.length} bytes), ${outDir}/vesper-bot.html (${botHtml.length} bytes)`)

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
  await page.goto(`file://${outDir}/vesper-page.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(1500)

  const popupState = () => page.evaluate(() => {
    const el = document.getElementById('popupOverlay')
    if (!el) {
      return { exists: false }
    }
    const cs = getComputedStyle(el)
    return { exists: true, display: cs.display, opacity: cs.opacity }
  })
  const state0 = await popupState()
  check('browser: popupOverlay visible on load', state0.exists && state0.display === 'flex' && Number(state0.opacity) > 0.9, JSON.stringify(state0))
  await page.screenshot({ path: `${outDir}/shot-built-popup.png` })

  // Close via the X button.
  await page.evaluate(() => document.querySelector('#popupOverlay .close-btn')?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  await sleep(700)
  const afterX = await popupState()
  check('browser: popup closes via X', afterX.display === 'none', JSON.stringify(afterX))

  // Close via backdrop click.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await sleep(1000)
  const state1 = await popupState()
  check('browser: popupOverlay re-shows after reload', state1.display === 'flex', JSON.stringify(state1))
  await page.mouse.click(10, 10)
  await sleep(700)
  const afterBackdrop = await popupState()
  check('browser: popup closes via backdrop click', afterBackdrop.display === 'none', JSON.stringify(afterBackdrop))

  // Close via Escape (click inside the popup card first so the main
  // document has keyboard focus; clicking the backdrop would close it).
  await page.reload({ waitUntil: 'domcontentloaded' })
  await sleep(1000)
  const wrapper = await page.evaluate(() => window.closePopup ? window.closePopup.toString().includes('lpgen-popup') : false)
  check('browser: LPGen wiring runs (closePopup is the wrapper)', wrapper)
  await page.evaluate(() => {
    const card = document.querySelector('#popupOverlay .popup-container')
    const r = card.getBoundingClientRect()
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await page.keyboard.press('Escape')
  await sleep(700)
  const afterEsc = await popupState()
  check('browser: popup closes via Escape', afterEsc.display === 'none', JSON.stringify(afterEsc))

  // Hero image renders (the gallery main image is the hero image).
  const hero = await page.evaluate(() => {
    const img = document.querySelector('img.main-image')
    return img ? { src: img.getAttribute('src'), w: img.naturalWidth, h: img.naturalHeight } : null
  })
  check('browser: hero image loads', !!hero && hero.w > 0 && hero.src.includes('placeholder-phone.jpg'), JSON.stringify(hero))
  await page.evaluate(() => document.querySelector('img.main-image')?.scrollIntoView({ block: 'center' }))
  await sleep(500)
  await page.screenshot({ path: `${outDir}/shot-built-page.png` })

  // BOT render.
  const botPage = await browser.newPage()
  await botPage.setViewport({ width: 1280, height: 900 })
  await botPage.goto(`file://${outDir}/vesper-bot.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(800)
  const botDom = await botPage.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popupOverlay, #gacorPopup').length,
    scripts: document.querySelectorAll('script').length
  }))
  check('browser: BOT renders brand + H1, no popup, no scripts',
    botDom.title.startsWith('Brand Kamu') && botDom.h1.includes('Brand Kamu') && botDom.popup === 0 && botDom.scripts === 0,
    JSON.stringify(botDom))
  await botPage.screenshot({ path: `${outDir}/shot-built-bot.png` })

  // Shared AMP render (boilerplate hides body up to 8s when the CDN runtime is unreachable).
  const ampPage = await browser.newPage()
  await ampPage.setViewport({ width: 1280, height: 900 })
  await ampPage.goto(`file://${outDir}/vesper-shared-amp.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(10500)
  const ampDom = await ampPage.evaluate(() => ({
    visible: getComputedStyle(document.body).visibility === 'visible',
    title: document.title,
    h1: document.querySelector('h1')?.textContent ?? '',
    popup: document.querySelectorAll('#popupOverlay, #gacorPopup').length,
    gameCards: document.querySelectorAll('.game-card').length,
    gameImgs: [...document.querySelectorAll('.game-card amp-img')].map(el => el.getAttribute('src')),
    text: document.body.innerText.slice(0, 160)
  }))
  check('browser: shared AMP renders Vesper brand + H1, no popup, 6 game cards',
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
