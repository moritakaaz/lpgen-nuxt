/**
 * Screenshot proof that the shared AMP hero uses the popup banner
 * (square) instead of the wide main banner for Aurum. Builds the Aurum
 * shared AMP with two different images: the main banner uses the
 * template slot banner (bhaZK7P.png, wide) while the popup banner uses
 * the phone placeholder. The AMP hero must show the phone image, not
 * the slot banner. Vesper (no popup field) falls back to its hero image.
 *
 * Usage: node scripts/verify-aurum.mjs (writes .verify/aurum/*.html first)
 *        node scripts/shot-amp-hero-popup.mjs
 * Writes: shot-amp-hero-popup.png
 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSharedAmp } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-amp-hero-popup`
const localLibs = '/tmp/amp-stage'
const localFa = '/tmp/amp-stage-fa'
const sleep = ms => new Promise(r => setTimeout(r, ms))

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
  const faDir = `${dir}/fa`
  mkdirSync(`${faDir}/css`, { recursive: true })
  mkdirSync(`${faDir}/webfonts`, { recursive: true })
  cpSync(`${localFa}/css/all.min.css`, `${faDir}/css/all.min.css`)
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
const aurumManifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))

function defaultState(manifest) {
  const state = {}
  for (const field of manifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  state.brand = 'Brand Kamu'
  return state
}

// Aurum: wide main banner vs square-ish popup banner — AMP hero must show the popup one.
const aurumState = defaultState(aurumManifest)
aurumState.hero_image_url = 'bhaZK7P.png'
aurumState.popup_banner_image_url = 'placeholder-phone.jpg'
const aurumAmp = buildSharedAmp(sharedAmp, aurumManifest, aurumState, settings)
const aurumPath = stageAmpPage('aurum', aurumAmp, 'aurum')

// Vesper: no popup field — AMP hero falls back to the hero image.
const vesperState = defaultState(vesperManifest)
const vesperAmp = buildSharedAmp(sharedAmp, vesperManifest, vesperState, settings)
const vesperPath = stageAmpPage('vesper', vesperAmp, 'vesper')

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
  await page.setViewport({ width: 420, height: 900 })
  await page.goto(`file://${aurumPath}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const hero = await page.evaluate(() => {
    const img = document.querySelector('.hero amp-img')
    return { src: img?.getAttribute('src'), rendered: !!img }
  })
  console.log('aurum AMP hero:', JSON.stringify(hero))
  if (hero.src !== 'assets/placeholder-phone.jpg') {
    throw new Error(`Aurum AMP hero is not the popup banner: ${hero.src}`)
  }
  await page.screenshot({ path: `${root}shot-amp-hero-popup.png` })
  console.log('wrote shot-amp-hero-popup.png')

  const vpage = await browser.newPage()
  await vpage.setViewport({ width: 420, height: 900 })
  await vpage.goto(`file://${vesperPath}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const vhero = await vpage.evaluate(() => {
    const img = document.querySelector('.hero amp-img')
    return { src: img?.getAttribute('src') }
  })
  console.log('vesper AMP hero:', JSON.stringify(vhero))
  if (vhero.src !== 'assets/placeholder-phone.jpg') {
    throw new Error(`Vesper AMP hero is not the hero image: ${vhero.src}`)
  }
  console.log('vesper fallback OK (hero image, not empty)')
} finally {
  await browser.close()
}
