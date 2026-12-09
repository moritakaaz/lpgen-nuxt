/**
 * Screenshots proving the AMP accent color choices change the shared AMP
 * visibly: builds the Vesper shared AMP with gold, blue, and yellow
 * accents and screenshots each at a mobile viewport. The sandboxed
 * Chromium has no internet, so the AMP runtime is staged locally (staging
 * only — the template still points at the CDN), plus a local copy of the
 * Font Awesome stylesheet and webfonts.
 *
 * Usage: node scripts/shot-amp-accent.mjs
 * Writes: shot-amp-accent-gold-v3.png, shot-amp-accent-blue-v3.png,
 *         shot-amp-accent-yellow-v3.png (v3: the page BASE backgrounds
 *         now follow the accent too — dark gold-black / dark blue-black,
 *         not dark red-black — on top of the v2 header/tint fix)
 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildSharedAmp } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-amp-accent`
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
const vesperManifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))

function stateWithAccent(hex) {
  const state = {}
  for (const field of vesperManifest.fields) {
    if (field.default !== undefined) {
      state[field.key] = JSON.parse(JSON.stringify(field.default))
    }
  }
  state.brand = 'Brand Kamu'
  state.amp_accent = hex
  return state
}

const pages = []
for (const [label, hex, shot] of [
  ['gold', '#d4af37', 'shot-amp-accent-gold-v3.png'],
  ['blue', '#2f7bff', 'shot-amp-accent-blue-v3.png'],
  ['yellow', '#ffd700', 'shot-amp-accent-yellow-v3.png']
]) {
  const amp = buildSharedAmp(sharedAmp, vesperManifest, stateWithAccent(hex), settings)
  pages.push([label, stageAmpPage(label, amp, 'vesper'), shot])
}

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
try {
  for (const [label, file, shot] of pages) {
    const page = await browser.newPage()
    await page.setViewport({ width: 480, height: 900 })
    await page.goto(`file://${file}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await sleep(5000)
    const probe = await page.evaluate(() => {
      const register = document.querySelector('.hero-register')
      const header = document.querySelector('.site-header')
      const title = document.querySelector('.game-section-title')
      return {
        visible: getComputedStyle(document.body).visibility,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bgMain: getComputedStyle(document.documentElement).getPropertyValue('--bg-main').trim(),
        bgCard: getComputedStyle(document.documentElement).getPropertyValue('--bg-card').trim(),
        registerBg: register ? getComputedStyle(register).backgroundImage.slice(0, 120) : null,
        headerBorder: header ? getComputedStyle(header).borderBottomColor : null,
        titleBg: title ? getComputedStyle(title).backgroundImage.slice(0, 140) : null
      }
    })
    console.log(label, JSON.stringify(probe))
    await page.screenshot({ path: `${root}${shot}`, fullPage: true })
    console.log('wrote', shot)
    await page.close()
  }
} finally {
  await browser.close()
}
