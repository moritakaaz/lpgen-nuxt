/**
 * Screenshot the built AMP with the phone placeholder in the game cards.
 *
 * Sandboxed Chromium has no network, so the AMP runtime cannot load from
 * cdn.ampproject.org and <amp-img> never upgrades (images stay blank).
 * This script builds a TEST COPY of the already-built AMP
 * (.verify/toto-4d-amp.html) that points the runtime + extensions at local
 * copies from the original AMP download — the real amp.html is untouched.
 *
 * Usage: node scripts/shot-amp-placeholder.mjs
 * Writes: shot-midas-amp-placeholder.png (project root)
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('..', import.meta.url).pathname
const verifyDir = `${root}.verify`
const builtAmp = readFileSync(`${verifyDir}/toto-4d-amp.html`, 'utf8')

// Local AMP runtime from the original AMP download (source-amp extraction).
const cdnSrc = '/home/hatch/workspace/lpgen-nuxt-work/source-amp/cdn.ampproject.org'
const cdnDest = `${verifyDir}/cdn.ampproject.org`
if (!existsSync(`${cdnDest}/v0.js`)) {
  mkdirSync(cdnDest, { recursive: true })
  cpSync(cdnSrc, cdnDest, { recursive: true })
  console.log('copied local AMP runtime to .verify/cdn.ampproject.org/')
}

// Test copy only: CDN -> local relative path.
const testAmp = builtAmp.split('https://cdn.ampproject.org/').join('./cdn.ampproject.org/')
writeFileSync(`${verifyDir}/toto-4d-amp-local.html`, testAmp)
console.log('test copy written: .verify/toto-4d-amp-local.html')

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
  await page.goto(`file://${verifyDir}/toto-4d-amp-local.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(6000)
  const state = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('amp-img')].map(el => ({
      alt: el.getAttribute('alt'),
      src: el.getAttribute('src'),
      naturalWidth: el.querySelector('img')?.naturalWidth ?? null
    }))
    const bodyVisible = getComputedStyle(document.body).visibility
    return { bodyVisible, imgs }
  })
  console.log('body visibility:', state.bodyVisible)
  for (const img of state.imgs) {
    console.log(`  amp-img alt=${img.alt} src=${img.src} naturalWidth=${img.naturalWidth}`)
  }
  // Scroll the game grid into view for the screenshot.
  await page.evaluate(() => document.querySelector('.game-section')?.scrollIntoView({ block: 'start' }))
  await sleep(1500)
  await page.screenshot({ path: `${root}shot-midas-amp-placeholder.png` })
  console.log('screenshot: shot-midas-amp-placeholder.png')
}
finally {
  await browser.close()
}
