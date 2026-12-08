/**
 * Staged screenshots for the new red shared AMP (DIAN's design, tokenised).
 * The sandboxed Chromium has no internet, so the AMP runtime cannot load
 * from its CDN there. This script stages COPIES of the real built pages
 * with the runtime downloaded locally (staging only — the template still
 * points at the CDN), plus a local copy of the Font Awesome stylesheet and
 * webfonts for the bottom-nav icons.
 *
 * Usage: node scripts/shot-shared-amp-red.mjs
 * Writes: shot-shared-amp-red-vesper.png, shot-shared-amp-red-midas.png,
 *         shot-shared-amp-red-square-hero.png
 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSharedAmp } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-shared-amp-red`
const localLibs = '/tmp/amp-stage'
const localFa = '/tmp/amp-stage-fa'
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
  mkdirSync(dir, { recursive: true })
  for (const file of ['v0.js', 'amp-animation-0.1.js', 'amp-position-observer-0.1.js', 'amp-analytics-0.1.js']) {
    cpSync(`${localLibs}/${file}`, `${dir}/${file}`)
  }
  const assetsLink = `${dir}/assets`
  if (!existsSync(assetsLink)) {
    symlinkSync(`${root}themes/${themeSlug}/assets`, assetsLink, 'dir')
  }
  // Font Awesome is loaded from the CDN in the template; stage a local copy
  // (CSS + webfonts, paths relative like the CDN) so the icons render here.
  const faDir = `${dir}/fa`
  mkdirSync(`${faDir}/css`, { recursive: true })
  mkdirSync(`${faDir}/webfonts`, { recursive: true })
  cpSync(`${localFa}/all.min.css`, `${faDir}/css/all.min.css`)
  for (const file of ['fa-brands-400.woff2', 'fa-brands-400.ttf', 'fa-regular-400.woff2', 'fa-regular-400.ttf', 'fa-solid-900.woff2', 'fa-solid-900.ttf', 'fa-v4compatibility.woff2', 'fa-v4compatibility.ttf']) {
    cpSync(`${localFa}/webfonts/${file}`, `${faDir}/webfonts/${file}`)
  }
  const staged = ampHtml
    .replaceAll('https://cdn.ampproject.org/v0.js', './v0.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-animation-0.1.js', './amp-animation-0.1.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-position-observer-0.1.js', './amp-position-observer-0.1.js')
    .replaceAll('https://cdn.ampproject.org/v0/amp-analytics-0.1.js', './amp-analytics-0.1.js')
    .replaceAll('https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css', './fa/css/all.min.css')
  writeFileSync(`${dir}/index.html`, staged)
  return `${dir}/index.html`
}

const sharedAmp = readFileSync(`${root}themes/shared/amp.html`, 'utf8')
const midasManifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))

const midasAmp = buildSharedAmp(sharedAmp, midasManifest, previewState(midasManifest), settings)
const midasPage = stageAmpPage('midas', midasAmp, 'midas')

const vesperAmp = buildSharedAmp(sharedAmp, vesperManifest, previewState(vesperManifest), settings)
const vesperPage = stageAmpPage('vesper', vesperAmp, 'vesper')

// Vesper with the OLD square banner swapped back in as the hero, so the
// shot proves object-fit crops instead of squishing (Vesper's real hero is
// now the phone image, which matches the box aspect).
const vesperSquareAmp = vesperAmp.replaceAll('assets/placeholder-phone.jpg', 'assets/slotgacorharini-univer.png')
const vesperSquarePage = stageAmpPage('vesper-square', vesperSquareAmp, 'vesper')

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
    ['vesper', vesperPage, 'shot-shared-amp-red-vesper.png'],
    ['midas', midasPage, 'shot-shared-amp-red-midas.png'],
    ['vesper-square', vesperSquarePage, 'shot-shared-amp-red-square-hero.png']
  ]) {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.goto(`file://${file}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await sleep(4000)
    const probe = await page.evaluate(() => {
      const header = document.querySelector('.site-header')
      const marqueeBar = document.querySelector('.marquee-bar')
      const hero = document.querySelector('.hero amp-img')
      const heroImg = hero?.querySelector('img')
      const gameImg = document.querySelector('.game-card amp-img img')
      const navIcons = [...document.querySelectorAll('.nav-bottom i')].map(el => el.className)
      const navIconEl = document.querySelector('.nav-bottom i')
      return {
        headerBottom: header ? Math.round(header.getBoundingClientRect().bottom) : null,
        marqueeTop: marqueeBar ? Math.round(marqueeBar.getBoundingClientRect().top) : null,
        marqueeIcon: document.querySelector('.marquee-icon')?.textContent ?? null,
        heroObjectFit: heroImg ? getComputedStyle(heroImg).objectFit : null,
        heroNatural: heroImg ? { w: heroImg.naturalWidth, h: heroImg.naturalHeight } : null,
        heroBox: hero ? { w: Math.round(hero.getBoundingClientRect().width), h: Math.round(hero.getBoundingClientRect().height) } : null,
        gameObjectFit: gameImg ? getComputedStyle(gameImg).objectFit : null,
        gameCards: document.querySelectorAll('.game-card').length,
        navIcons,
        navIconSize: navIconEl ? getComputedStyle(navIconEl).fontSize : null,
        faLoaded: document.fonts.check('900 16px "Font Awesome 6 Free"'),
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

  // Hover state: first Vesper game card, shine sweep mid-flight.
  const hoverPage = await browser.newPage()
  await hoverPage.setViewport({ width: 1280, height: 900 })
  await hoverPage.goto(`file://${vesperPage}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(4000)
  await hoverPage.evaluate(() => {
    document.querySelector('.nav-bottom').style.display = 'none'
    document.querySelector('.game-card').scrollIntoView({ block: 'center' })
  })
  await sleep(500)
  await hoverPage.hover('.game-card')
  await sleep(700)
  const sectionBox = await hoverPage.evaluate(() => {
    const el = document.querySelector('.game-section')
    const r = el.getBoundingClientRect()
    return { x: Math.max(0, r.x + window.scrollX - 20), y: Math.max(0, r.y + window.scrollY - 20), width: r.width + 40, height: r.height + 40 }
  })
  const hoverProbe = await hoverPage.evaluate(() => {
    const card = document.querySelector('.game-card')
    const cs = getComputedStyle(card)
    const after = getComputedStyle(card, '::after')
    return { transform: cs.transform, filter: cs.filter, afterLeft: after.left }
  })
  console.log('hover', JSON.stringify(hoverProbe))
  await hoverPage.screenshot({ path: `${root}shot-shared-amp-red-vesper-hover.png`, clip: sectionBox })
  console.log('wrote shot-shared-amp-red-vesper-hover.png')
  await hoverPage.close()
} finally {
  await browser.close()
}
