/**
 * Screenshot proof for the Aurum theme.
 *
 * Builds the Aurum theme with the real builder (brand BAJAWATOTO) and
 * renders the built HTML in sandboxed Chromium via file:// with local
 * assets. The popup is closed first so the dark-gold lobby, hero banner,
 * announcements and jackpot are visible, then re-shown for the popup shot.
 *
 * Usage: node scripts/verify-aurum.mjs  (writes .verify/aurum/*.html first)
 *        node scripts/shot-aurum.mjs
 * Writes: shot-aurum.png, shot-aurum-popup.png
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const outDir = `${root}.verify/aurum`

const manifest = JSON.parse(readFileSync(`${root}themes/aurum/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/aurum/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'BAJAWATOTO'
const settings = { domainDasar: 'https://bajawatoto.example', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)
if (!existsSync(`${outDir}/assets`)) {
  throw new Error('run scripts/verify-aurum.mjs first (it creates the assets symlink)')
}
writeFileSync(`${outDir}/aurum-bajawatoto.html`, html)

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
  await page.goto(`file://${outDir}/aurum-bajawatoto.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(1500)
  const state = await page.evaluate(() => {
    const el = document.getElementById('popup_modal')
    return { popup: el ? getComputedStyle(el).display : 'missing', title: document.title }
  })
  console.log('state:', JSON.stringify(state))
  // The header logo is an animated GIF that fades in and out on a ~5s
  // loop, so close the popup and shoot the page while the logo is visible.
  await page.evaluate(() => window.closePopup())
  await sleep(600)
  await page.screenshot({ path: `${root}shot-aurum.png` })
  console.log('wrote shot-aurum.png')
  await page.evaluate(() => window.postMessage({ type: 'lpgen-popup', action: 'show' }, '*'))
  await sleep(900)
  await page.screenshot({ path: `${root}shot-aurum-popup.png` })
  console.log('wrote shot-aurum-popup.png')
} finally {
  await browser.close()
}
