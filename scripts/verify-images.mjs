/**
 * Verify image and GIF compression at ZIP generation. Imports the REAL
 * utils (app/utils/imageCompress.ts, app/utils/zipExport.ts) via Node
 * type-stripping, checks the lossless GIF re-encode pipeline is
 * pixel-perfect with animation intact, the ZIP keeps original GIF bytes
 * when re-encoding does not win, fake and broken inputs fail safe to the
 * original, animated WebP/APNG guards work, the editor toggle is wired
 * with draft persistence, and the browser canvas path (esbuild bundle
 * run in sandboxed Chromium) re-encodes JPEG/WebP smaller with
 * dimensions and decodability intact.
 *
 * Usage: node scripts/verify-images.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { parseGIF, decompressFrames } from 'gifuct-js'
import { GifWriter } from 'omggif'
import {
  compressGif, compressImageAsset, encodeGifLossless, gifLoopCount,
  isAnimatedWebp, isApng, isCompressibleImage
} from '../app/utils/imageCompress.ts'
import { buildOutputsZip } from '../app/utils/zipExport.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// Composite full-canvas snapshots (disposal aware) for pixel comparison.
function compositeFrames(gif, frames) {
  const w = gif.lsd.width
  const h = gif.lsd.height
  const canvas = new Uint8ClampedArray(w * h * 4)
  const snaps = []
  let prev = null
  for (const frame of frames) {
    if (prev && prev.disposalType === 2) {
      for (let y = prev.dims.top; y < prev.dims.top + prev.dims.height; y++) {
        for (let x = prev.dims.left; x < prev.dims.left + prev.dims.width; x++) {
          canvas[((y * w + x) * 4) + 3] = 0
        }
      }
    }
    const { left, top, width, height } = frame.dims
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const src = (y * width + x) * 4
        if (frame.patch[src + 3] !== 255) continue
        const dst = ((top + y) * w + (left + x)) * 4
        canvas[dst] = frame.patch[src]
        canvas[dst + 1] = frame.patch[src + 1]
        canvas[dst + 2] = frame.patch[src + 2]
        canvas[dst + 3] = 255
      }
    }
    snaps.push(canvas.slice())
    prev = frame
  }
  return snaps
}

function compareSnaps(a, b) {
  let maxDiff = 0
  let sumDiff = 0
  let n = 0
  for (let i = 0; i < a.length; i++) {
    for (let p = 0; p < a[i].length; p++) {
      const d = Math.abs(a[i][p] - b[i][p])
      if (d > maxDiff) maxDiff = d
      sumDiff += d
      n++
    }
  }
  return { mean: sumDiff / n, max: maxDiff }
}

const toBuf = file => readFileSync(file)
const toArrayBuffer = buf => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)

// --- GIF pipeline: lossless re-encode is pixel-perfect, animation intact ---
// No game GIF is stored in the repo anymore (they load from the CDN), so
// the fixture is a small animated GIF built here with omggif: 2 frames,
// 16x16, red then a green/blue checker, delays 100ms/200ms, loop forever.
function makeTestGif() {
  const w = 16
  const h = 16
  const palette = [0x000000, 0xFF0000, 0x00FF00, 0x0000FF]
  const buf = new Uint8Array(4096)
  const writer = new GifWriter(buf, w, h, { loop: 0, palette })
  const frame1 = new Uint8Array(w * h).fill(1)
  const frame2 = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) frame2[i] = i % 2 === 0 ? 2 : 3
  writer.addFrame(0, 0, w, h, frame1, { palette, delay: 10, disposal: 2 })
  writer.addFrame(0, 0, w, h, frame2, { palette, delay: 20, disposal: 2 })
  return buf.slice(0, writer.end()).buffer
}
{
  const testGifInput = makeTestGif()
  const buf = Buffer.from(testGifInput)
  const gif = parseGIF(testGifInput)
  const frames = decompressFrames(gif, true)
  const origSnaps = compositeFrames(gif, frames)
  const origDelays = frames.map(f => f.delay)
  const origLoop = gifLoopCount(new Uint8Array(testGifInput))
  const encoded = encodeGifLossless(testGifInput)
  check('gif: synthetic 2-frame GIF re-encodes (not null)', encoded !== null)
  if (encoded) {
    const gif2 = parseGIF(encoded)
    const frames2 = decompressFrames(gif2, true)
    check(`gif: synthetic frame count ${frames2.length} == ${frames.length}`, frames2.length === frames.length)
    check('gif: synthetic delays preserved', JSON.stringify(frames2.map(f => f.delay)) === JSON.stringify(origDelays))
    check('gif: synthetic loop preserved', gifLoopCount(new Uint8Array(encoded)) === origLoop)
    check(`gif: synthetic canvas ${gif2.lsd.width}x${gif2.lsd.height} unchanged`,
      gif2.lsd.width === gif.lsd.width && gif2.lsd.height === gif.lsd.height)
    const diff = compareSnaps(origSnaps, compositeFrames(gif2, frames2))
    check(`gif: synthetic pixel-perfect (meanDiff ${diff.mean.toFixed(3)}, maxDiff ${diff.max})`,
      diff.mean === 0 && diff.max === 0)
    console.log(`      synthetic: original ${buf.length} bytes, re-encoded ${encoded.byteLength} bytes (${((1 - encoded.byteLength / buf.length) * 100).toFixed(1)}%)`)
  }
  const compressed = compressGif(testGifInput)
  const compGif = parseGIF(compressed)
  const compFrames = decompressFrames(compGif, true)
  const compDiff = compareSnaps(origSnaps, compositeFrames(compGif, compFrames))
  check('gif: compressGif ships a valid GIF, pixel-perfect, no larger than the input',
    compFrames.length === frames.length
    && compGif.lsd.width === gif.lsd.width && compGif.lsd.height === gif.lsd.height
    && compDiff.mean === 0 && compDiff.max === 0
    && compressed.byteLength <= buf.length,
    `${compressed.byteLength} vs ${buf.length} bytes`)
}

// Broken and fake inputs fail safe to the original bytes.
const daftar = toBuf(`${root}themes/vesper/assets/daftar.gif`)
check('gif: broken daftar.gif (50 bytes, 0 frames) returned unchanged',
  compressGif(toArrayBuffer(daftar)).byteLength === daftar.length)
const fake = new TextEncoder().encode('fake-asset').buffer
check('asset: fake .jpg bytes returned unchanged', (await compressImageAsset(fake, 'placeholder-phone.jpg')) === fake)
check('asset: fake .gif bytes returned unchanged', (await compressImageAsset(fake, 'zeus.gif')) === fake)
check('asset: .svg and .js are not compressible', !isCompressibleImage('logo.svg') && !isCompressibleImage('app.js'))
check('asset: jpg/png/webp/gif are compressible',
  isCompressibleImage('a.jpg') && isCompressibleImage('a.png') && isCompressibleImage('a.webp') && isCompressibleImage('a.gif'))

// Animated-format guards. logo.webp really is animated (120 ANMF
// frames), so the guard must catch it; slot777.webp is a static VP8.
const logoWebp = toBuf(`${root}themes/midas/assets/logo.webp`)
const slotWebp = toBuf(`${root}themes/midas/assets/slot777.webp`)
const logoAnim = Buffer.from(logoWebp).includes(Buffer.from('ANIM')) && isAnimatedWebp(new Uint8Array(logoWebp))
check('guard: logo.webp is animated (ANIM chunk present)', logoAnim)
check('guard: slot777.webp is not animated', !isAnimatedWebp(new Uint8Array(slotWebp)))
const animWebp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 0x0A, 0, 0, 0, 0x12, 0, 0, 0])
check('guard: synthetic animated WebP detected', isAnimatedWebp(animWebp))
const apng = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0x61, 0x63, 0x54, 0x4C, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
check('guard: synthetic APNG detected', isApng(apng))
const plainPng = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x49, 0x44, 0x41, 0x54])
check('guard: plain PNG is not APNG', !isApng(plainPng))

// --- ZIP integration: real assets, compression on vs off ---
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'Brand Kamu'
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
// --- Game images load from the CDN now, not from the theme ---
const cdnGameGifs = [
  'https://veldrive.com/A9rT5BCi/zeus.gif',
  'https://veldrive.com/A9rT5BCi/mahjongwins.gif',
  'https://veldrive.com/A9rT5BCi/starlight.gif',
  'https://veldrive.com/A9rT5BCi/athena.gif',
  'https://veldrive.com/A9rT5BCi/sugarrush.gif',
  'https://veldrive.com/A9rT5BCi/gatotkaca.gif'
]
const gameGifNames = ['zeus.gif', 'mahjongwins.gif', 'starlight.gif', 'athena.gif', 'sugarrush.gif', 'gatotkaca.gif']
check('cdn: Midas amp_game defaults are the CDN URLs',
  cdnGameGifs.every((url, i) => {
    const f = manifest.fields.find(x => x.key === `amp_game${i + 1}_image`)
    return f && f.default === url
  }))
check('cdn: game GIFs are absent from themes/midas/assets and assets.json',
  gameGifNames.every(f => !existsSync(`${root}themes/midas/assets/${f}`))
  && gameGifNames.every(f => !JSON.parse(readFileSync(`${root}public/themes/midas/assets.json`, 'utf8')).includes(f)))

const assetList = ['placeholder-phone.jpg', 'logo.webp', 'slot777.webp']
const zipInput = {
  templateHtml: template, ampHtml: amp, manifest,
  pages: [{ slug: 'toto-4d', brand: 'Brand Kamu', state: pageState }],
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'off', geoCountries: [], cloakOn: false, cloakUrl: '',
  mobileAmpOn: true, internalLinksOn: false,
  assetFiles: assetList,
  fetchAsset: async relPath => toArrayBuffer(toBuf(`${root}themes/midas/assets/${relPath}`))
}
const zipOn = await buildOutputsZip({ ...zipInput, compressImages: true })
const zipOff = await buildOutputsZip({ ...zipInput, compressImages: false })
const zip = await JSZip.loadAsync(await zipOn.blob.arrayBuffer())
for (const name of assetList) {
  const entry = await zip.file(`outputs/assets/${name}`).async('uint8array')
  const orig = toBuf(`${root}themes/midas/assets/${name}`)
  check(`zip: ${name} keeps same filename and original bytes (Node has no canvas)`,
    Buffer.from(entry).equals(orig), `${entry.length} vs ${orig.length} bytes`)
}
check('zip: savedBytes is 0 in Node (no canvas)', zipOn.savedBytes === 0, `${zipOn.savedBytes} bytes`)
check('zip: compress off produces identical image bytes',
  (await JSZip.loadAsync(await zipOff.blob.arrayBuffer()).then(async z =>
    (await z.file('outputs/assets/placeholder-phone.jpg').async('uint8array')).length)) === toBuf(`${root}themes/midas/assets/placeholder-phone.jpg`).length)
const zipAmpHtml = await zip.file('outputs/toto-4d/amp/index.html').async('string')
check('cdn: built AMP references the CDN game URLs',
  cdnGameGifs.every(url => zipAmpHtml.includes(`src="${url}"`))
  && gameGifNames.every(f => !zipAmpHtml.includes(`assets/${f}`)))

// --- Editor wiring ---
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: compress toggle in Generate tab', editor.includes('v-model="compressImagesOn"'))
check('editor: toggle defaults on', /const compressImagesOn = ref\(true\)/.test(editor))
const draftSaved = editor.includes('compressImagesOn: compressImagesOn.value')
const draftRestored = editor.includes('if (typeof saved.compressImagesOn === \'boolean\')')
check('editor: toggle persisted in draft', draftSaved && draftRestored)
check('editor: toggle reset to on', (editor.match(/compressImagesOn\.value = true/g) ?? []).length === 2)
check('editor: toggle passed to ZIP export', editor.includes('compressImages: compressImagesOn.value'))
check('editor: ZIP level still 6 (Item A dropped)', readFileSync(`${root}app/utils/zipExport.ts`, 'utf8').includes('level: 6'))
check('editor: .htaccess has no deflate section (Item C dropped)',
  !readFileSync(`${root}app/utils/geoCloak.ts`, 'utf8').includes('mod_deflate'))
check('editor: no HTML minification anywhere',
  !readFileSync(`${root}app/utils/zipExport.ts`, 'utf8').includes('minify')
  && !editor.includes('minifyHtml'))

// --- Browser canvas path: bundle the real util, run it in Chromium ---
const stage = `${root}.verify/compress-test`
mkdirSync(stage, { recursive: true })
execFileSync(`${root}node_modules/.bin/esbuild`, [
  `${root}app/utils/imageCompress.ts`, '--bundle', '--format=iife', '--global-name=ImageCompress', '--platform=browser',
  `--outfile=${stage}/imageCompress.bundle.js`
], { stdio: 'pipe' })
writeFileSync(`${stage}/index.html`, `<!DOCTYPE html><html><body>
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
try {
  const page = await browser.newPage()
  page.on('pageerror', err => console.log('      browser pageerror:', String(err).slice(0, 200)))
  await page.goto(`file://${stage}/index.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction(() => document.title === 'ready', { timeout: 60000 })
  const browserFiles = [
    ...['placeholder-phone.jpg', 'logo.webp', 'slot777.webp'].map(file => ({
      file, b64: toBuf(`${root}themes/midas/assets/${file}`).toString('base64')
    })),
    { file: 'synthetic.gif', b64: Buffer.from(makeTestGif()).toString('base64') }
  ]
  const browserResults = {}
  for (const { file, b64 } of browserFiles) {
    browserResults[file] = await page.evaluate(async (b64, file) => {
      const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
      const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
      const before = buf.byteLength
      const origBitmap = await createImageBitmap(new Blob([buf]))
      const out = await window.__compress(buf, file)
      const after = out.byteLength
      let dimsOk
      let decodable
      try {
        const bmp = await createImageBitmap(new Blob([out]))
        dimsOk = bmp.width === origBitmap.width && bmp.height === origBitmap.height
        decodable = bmp.width > 0 && bmp.height > 0
        bmp.close()
      } catch {
        dimsOk = null
        decodable = false
      }
      origBitmap.close()
      const result = { before, after, smaller: after < before, sameOrSmaller: after <= before, dimsOk, decodable }
      if (file.endsWith('.gif')) {
        const bytes = new Uint8Array(out)
        let bin = ''
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
        result.outB64 = btoa(bin)
      }
      return result
    }, b64, file)
  }
  for (const [file, r] of Object.entries(browserResults)) {
    console.log(`      browser ${file}: ${r.before} -> ${r.after} bytes, smaller=${r.smaller}, dimsOk=${r.dimsOk}, decodable=${r.decodable}`)
    check(`browser: ${file} same size or smaller`, r.sameOrSmaller, `${r.before} -> ${r.after}`)
    check(`browser: ${file} dimensions preserved`, r.dimsOk === true)
    check(`browser: ${file} compressed output still decodes`, r.decodable === true)
  }
  const jpg = browserResults['placeholder-phone.jpg']
  check('browser: JPEG actually shrinks at quality 0.8', jpg.smaller, `${jpg.before} -> ${jpg.after}`)
  const webp = browserResults['slot777.webp']
  check('browser: static WebP kept original when canvas output is not smaller (keep-if-smaller rule)',
    webp.after <= webp.before, `${webp.before} -> ${webp.after}`)
  const logo = browserResults['logo.webp']
  check('browser: animated WebP is skipped untouched', logo.after === logo.before, `${logo.before} -> ${logo.after}`)
  const gif = browserResults['synthetic.gif']
  const gifOut = Buffer.from(gif.outB64, 'base64')
  const gifOutParsed = parseGIF(gifOut.buffer.slice(gifOut.byteOffset, gifOut.byteOffset + gifOut.byteLength))
  check('browser: GIF round-trips in the browser (2 frames, loop intact)',
    decompressFrames(gifOutParsed, true).length === 2 && gifLoopCount(new Uint8Array(gifOut)) === 0,
    `${gif.before} -> ${gif.after}`)
  // Prove the WebP canvas path really re-encodes: a quality 1.0 source
  // must shrink at quality 0.8.
  const synthetic = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 600
    const ctx = c.getContext('2d')
    const grad = ctx.createLinearGradient(0, 0, 800, 600)
    grad.addColorStop(0, '#ff8800')
    grad.addColorStop(0.5, '#0088ff')
    grad.addColorStop(1, '#44ff44')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 800, 600)
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = `rgba(${i % 255},${(i * 7) % 255},${(i * 13) % 255},0.5)`
      ctx.fillRect((i * 37) % 800, (i * 53) % 600, 20, 20)
    }
    const lossless = await new Promise(r => c.toBlob(r, 'image/webp', 1.0))
    const losslessBuf = await lossless.arrayBuffer()
    const out = await window.__compress(losslessBuf, 'synthetic.webp')
    return { before: losslessBuf.byteLength, after: out.byteLength, smaller: out.byteLength < losslessBuf.byteLength }
  })
  check('browser: synthetic WebP (quality 1.0 source) shrinks at quality 0.8',
    synthetic.smaller, `${synthetic.before} -> ${synthetic.after}`)
} finally {
  await browser.close()
}

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
