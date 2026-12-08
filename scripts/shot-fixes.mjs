/**
 * Staged screenshots for the hero + BOT FAQ + object-fit + nav-icon fixes.
 * The sandboxed Chromium has no internet, so the AMP runtime and Font
 * Awesome cannot load from their CDNs there. This script stages COPIES of
 * the real built pages with the runtime + FA files downloaded locally
 * (staging only — the templates still point at the CDNs). It also
 * screenshots the built Vesper BOT page scrolled to the FAQ section.
 *
 * Usage: node scripts/shot-fixes.mjs
 * Writes: shot-vesper-phone-hero.png, shot-vesper-bot-faq.png,
 *         shot-shared-amp-icons.png, shot-shared-amp-square-hero.png
 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSharedAmp } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-fixes`
const localLibs = '/tmp/amp-stage'
const sleep = ms => new Promise(r => setTimeout(r, ms))

const previewState = (manifest) => {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  state.brand = 'Brand Kamu'
  return state
}
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }

function stageAmpPage(name, ampHtml, themeSlug) {
  const dir = `${stage}/${name}`
  mkdirSync(`${dir}/css`, { recursive: true })
  mkdirSync(`${dir}/webfonts`, { recursive: true })
  for (const file of ['v0.js', 'amp-animation-0.1.js', 'amp-position-observer-0.1.js', 'amp-analytics-0.1.js']) {
    cpSync(`${localLibs}/${file}`, `${dir}/${file}`)
  }
  cpSync(`${localLibs}/all.min.css`, `${dir}/css/all.min.css`)
  cpSync(`${localLibs}/webfonts/fa-solid-900.woff2`, `${dir}/webfonts/fa-solid-900.woff2`)
  const assetsLink = `${dir}/assets`
  if (!existsSync(assetsLink)) {
    symlinkSync(`${root}themes/${themeSlug}/assets`, assetsLink, 'dir')
  }
  const staged = ampHtml
    .replaceAll('https://cdn.ampproject.org/v0.js', './v0.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-animation-0.1.js', './amp-animation-0.1.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-position-observer-0.1.js', './amp-position-observer-0.1.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-analytics-0.1.js', './amp-analytics-0.1.js')
    .replaceAll('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css', './css/all.min.css')
  writeFileSync(`${dir}/index.html`, staged)
  return `${dir}/index.html`
}

const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
const midasManifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))

// Midas shared AMP (6 game cards) — proves game-card object-fit + nav icons.
const midasAmp = buildSharedAmp(sharedAmp, midasManifest, previewState(midasManifest), settings)
const midasPage = stageAmpPage('midas', midasAmp, 'midas')

// Vesper shared AMP with the OLD square banner swapped back in as the hero,
// so the shot proves object-fit crops instead of squishing (Vesper's real
// hero is now the phone image, which matches the box aspect).
const vesperAmp = buildSharedAmp(sharedAmp, vesperManifest, previewState(vesperManifest), settings)
  .replaceAll('assets/placeholder-phone.jpg', 'assets/slotgacorharini-univer.png')
const vesperPage = stageAmpPage('vesper', vesperAmp, 'vesper')

const require = createRequire(import.meta.url)

const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
try {
  for (const [label, file, shot] of [
    ['midas', midasPage, 'shot-shared-amp-icons.png'],
    ['vesper-square', vesperPage, 'shot-shared-amp-square-hero.png']
  ]) {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.goto(`file://${file}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await sleep(4000)
    const probe = await page.evaluate(() => {
      const hero = document.querySelector('.hero amp-img')
      const heroImg = hero?.querySelector('img')
      const heroBox = hero?.getBoundingClientRect()
      const nav = document.querySelector('.nav-bottom')
      const navStyle = nav ? getComputedStyle(nav) : null
      const icons = [...document.querySelectorAll('.nav-bottom .nav-bottom i, .nav-bottom i')].map(el => ({
        cls: el.getAttribute('class'),
        w: el.getBoundingClientRect().width,
        h: el.getBoundingClientRect().height
      }))
      const gameImg = document.querySelector('.game-card amp-img img')
      const gameBox = gameImg?.getBoundingClientRect()
      return {
        heroBox: heroBox ? { w: Math.round(heroBox.width), h: Math.round(heroBox.height) } : null,
        heroObjectFit: heroImg ? getComputedStyle(heroImg).objectFit : null,
        heroNatural: heroImg ? { w: heroImg.naturalWidth, h: heroImg.naturalHeight } : null,
        gameBox: gameBox ? { w: Math.round(gameBox.width), h: Math.round(gameBox.height) } : null,
        gameObjectFit: gameImg ? getComputedStyle(gameImg).objectFit : null,
        navOpacity: navStyle?.opacity,
        navTransform: navStyle?.transform,
        icons,
        faLoaded: document.fonts ? document.fonts.check('16px "Font Awesome 6 Free"') : null,
        bodyVisible: getComputedStyle(document.body).visibility
      }
    })
    console.log(label, JSON.stringify(probe))
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await sleep(1500)
    await page.screenshot({ path: `${root}${shot}`, fullPage: true })
    console.log('wrote', shot)
    await page.close()
  }

  // Vesper BOT page, scrolled to the FAQ section.
  const botPage = await browser.newPage()
  await botPage.setViewport({ width: 1280, height: 900 })
  await botPage.goto(`file://${root}.verify/vesper/vesper-bot.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(800)
  await botPage.evaluate(() => document.querySelector('#faq')?.scrollIntoView({ block: 'start' }))
  await sleep(500)
  await botPage.screenshot({ path: `${root}shot-vesper-bot-faq.png` })
  console.log('wrote shot-vesper-bot-faq.png')
  await botPage.close()
} finally {
  await browser.close()
}
