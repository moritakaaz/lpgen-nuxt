/**
 * Staged screenshot of the Midas human page with browser-compressed
 * images. Builds the page with the REAL builder, compresses the raster
 * assets with the REAL util (esbuild bundle run in sandboxed Chromium),
 * stages an original and a compressed copy side by side, checks the
 * rendered text and image sizes match, and screenshots the compressed
 * page. The sandboxed Chromium has no network, so the page is served
 * from .verify via file:// with local assets.
 *
 * Usage: node scripts/shot-compressed-images.mjs
 * Writes: shot-compressed-images.png
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync, cpSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const stage = `${root}.verify/shot-compressed`
mkdirSync(stage, { recursive: true })
const sleep = ms => new Promise(r => setTimeout(r, ms))

const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const html = buildTheme(template, manifest, pageState, settings)

// Bundle the real util as an IIFE: classic scripts load from file://,
// ES module scripts are blocked by CORS there.
execFileSync(`${root}node_modules/.bin/esbuild`, [
  `${root}app/utils/imageCompress.ts`, '--bundle', '--format=iife', '--global-name=ImageCompress', '--platform=browser',
  `--outfile=${stage}/imageCompress.bundle.js`
], { stdio: 'pipe' })
writeFileSync(`${stage}/harness.html`, `<!DOCTYPE html><html><body>
<script src="./imageCompress.bundle.js"></script>
<script>
window.__compress = ImageCompress.compressImageAsset
document.title = 'ready'
</script></body></html>`)

const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new',
  pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const compressed = {}
try {
  const page = await browser.newPage()
  page.on('pageerror', err => console.log('browser pageerror:', String(err).slice(0, 200)))
  await page.goto(`file://${stage}/harness.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.title === 'ready', { timeout: 60000 })
  for (const file of ['placeholder-phone.jpg', 'logo.webp', 'slot777.webp']) {
    const orig = readFileSync(`${root}themes/midas/assets/${file}`)
    const b64 = orig.toString('base64')
    const outB64 = await page.evaluate(async (b64, file) => {
      const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
      const out = await window.__compress(buf, file)
      const bytes = new Uint8Array(out)
      let bin = ''
      for (let i = 0; i < bytes.length; i += 8192) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
      }
      return btoa(bin)
    }, b64, file)
    const outBuf = Buffer.from(outB64, 'base64')
    compressed[file] = { before: orig.length, after: outBuf.length }
    console.log(`${file}: ${orig.length} -> ${outBuf.length} bytes`)
    writeFileSync(`${stage}/${file}.compressed`, outBuf)
  }

  // Stage the two renders: original assets vs compressed assets.
  const origDir = `${stage}/orig`
  const compDir = `${stage}/compressed`
  mkdirSync(origDir, { recursive: true })
  mkdirSync(`${compDir}/assets`, { recursive: true })
  writeFileSync(`${origDir}/index.html`, html)
  writeFileSync(`${compDir}/index.html`, html)
  if (!existsSync(`${origDir}/assets`)) {
    symlinkSync(`${root}themes/midas/assets`, `${origDir}/assets`, 'dir')
  }
  cpSync(`${root}themes/midas/assets`, `${compDir}/assets`, { recursive: true })
  for (const file of Object.keys(compressed)) {
    cpSync(`${stage}/${file}.compressed`, `${compDir}/assets/${file}`)
  }

  const renderInfo = async (url) => {
    const p = await browser.newPage()
    await p.setViewport({ width: 1280, height: 900 })
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await p.evaluate(() => document.querySelector('.lp-hero-card')?.scrollIntoView())
    await sleep(1500)
    const info = await p.evaluate(() => ({
      text: document.body.innerText.replace(/\s+/g, ' ').trim(),
      imgs: [...document.images].map(img => ({ src: img.getAttribute('src'), w: img.naturalWidth, h: img.naturalHeight }))
    }))
    return { page: p, info }
  }
  const origRender = await renderInfo(`file://${origDir}/index.html`)
  const compRender = await renderInfo(`file://${compDir}/index.html`)
  const textSame = origRender.info.text === compRender.info.text
  const imgsSame = JSON.stringify(origRender.info.imgs) === JSON.stringify(compRender.info.imgs)
  console.log(`rendered text identical: ${textSame} (${origRender.info.text.length} chars)`)
  console.log(`image list identical (src + natural size, ${compRender.info.imgs.length} imgs): ${imgsSame}`)
  if (!textSame || !imgsSame) {
    console.log('MISMATCH — original imgs:', JSON.stringify(origRender.info.imgs.slice(0, 5)))
    console.log('MISMATCH — compressed imgs:', JSON.stringify(compRender.info.imgs.slice(0, 5)))
    process.exitCode = 1
  }
  await compRender.page.screenshot({ path: `${root}shot-compressed-images.png` })
  console.log(`screenshot: ${root}shot-compressed-images.png`)
  await origRender.page.close()
  await compRender.page.close()
} finally {
  await browser.close()
}
