/**
 * Screenshot the Vesper theme in the editor (SSR snapshot, same approach as
 * scripts/shot-tabs.mjs). The sandboxed browser cannot reach the local
 * preview server, so the editor is snapshotted from SSR and the preview
 * placeholder is replaced with the built Vesper HTML in a srcdoc iframe.
 * The SSR renders the default theme (Midas), so the theme name, column
 * count and Konten field rows are swapped for Vesper's manifest data.
 *
 * Usage: bun run preview --port 3100 --host 127.0.0.1  (in another shell)
 *        node scripts/shot-vesper.mjs
 * Writes: shot-vesper-editor-desktop.png, shot-vesper-editor-mobile.png
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { buildTheme } from '../app/utils/buildTheme.ts'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`

const manifest = JSON.parse(readFileSync(`${root}themes/vesper/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/vesper/template.html`, 'utf8')

const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) {
    pageState[field.key] = JSON.parse(JSON.stringify(field.default))
  }
}
pageState.brand = 'Brand Kamu'
const settings = { domainDasar: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example', slug: 'toto-4d', assetBase: 'assets/' }
const builtHtml = buildTheme(template, manifest, pageState, settings)

const ssrRes = await fetch(`${base}/`)
if (!ssrRes.ok) {
  throw new Error(`preview server not reachable at ${base} (HTTP ${ssrRes.status})`)
}
let ssr = await ssrRes.text()

const cssHrefs = [...ssr.matchAll(/<link rel="stylesheet" href="([^"]+)"[^>]*>/g)].map(m => m[1])
for (const href of cssHrefs) {
  const css = await (await fetch(`${base}${href}`)).text()
  ssr = ssr.replace(
    new RegExp(`<link rel="stylesheet" href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`),
    () => `<style>\n${css}\n</style>`
  )
}
ssr = ssr.replace(/<link rel="modulepreload"[^>]*>/g, '')
ssr = ssr.replace(/<link rel="preload" as="fetch"[^>]*>/g, '')
ssr = ssr.replace(/<script type="module"[^>]*src="[^"]*"[^>]*>\s*<\/script>/g, '')

function escapeAttr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Balanced <div>…</div> span starting at `start` (index of '<div').
function balancedDiv(html, start) {
  let depth = 0
  const re = /<div[\s>]|<\/div>/g
  re.lastIndex = start
  let m
  while ((m = re.exec(html)) !== null) {
    depth += m[0] === '</div>' ? -1 : 1
    if (depth === 0) {
      return html.slice(start, m.index + m[0].length)
    }
  }
  throw new Error('unbalanced div')
}

// Top-level <div> children of a container's inner HTML.
function topLevelDivs(inner) {
  const rows = []
  let i = 0
  while (true) {
    const start = inner.indexOf('<div', i)
    if (start === -1) {
      break
    }
    const row = balancedDiv(inner, start)
    rows.push(row)
    i = start + row.length
  }
  return rows
}

// --- Swap the Konten field rows for Vesper's ---
const kontenStart = ssr.indexOf('<div class="space-y-3">')
if (kontenStart === -1) {
  throw new Error('Konten fields container not found in SSR')
}
const container = balancedDiv(ssr, kontenStart)
const inner = container.replace(/^<div class="space-y-3">/, '').replace(/<\/div>$/, '')
const rows = topLevelDivs(inner)
const slugRow = rows.find(r => r.includes('>Slug</label>'))
const brandRow = rows.find(r => r.includes('>Brand</label>'))
if (!slugRow || !brandRow) {
  throw new Error('Slug/Brand field rows not found in SSR')
}
const SEO_KEYS = ['title', 'meta_description', 'canonical', 'amphtml', 'amp_path', 'gtag_id']
const kontenFields = manifest.fields.filter(f => f.type !== 'image' && f.key !== 'asset_base' && !SEO_KEYS.includes(f.key))
const vesperRows = [slugRow]
for (const field of kontenFields) {
  const value = field.key === 'brand' ? 'Brand Kamu' : String(field.default ?? '')
  const row = brandRow
    .replace('>Brand</label>', `>${escapeHtml(field.label)}</label>`)
    .replace(/value="[^"]*"/, `value="${escapeAttr(value)}"`)
  vesperRows.push(row)
}
ssr = ssr.replace(container, () => `<div class="space-y-3">${vesperRows.join('')}</div>`)
console.log(`Konten rows: ${rows.length} (Midas) -> ${vesperRows.length} (Vesper)`)

// --- Theme name / column count ---
ssr = ssr.replace('>Midas<!--', '>Vesper<!--')
ssr = ssr.replace('tema Midas (midas)', 'tema Vesper (vesper)')
ssr = ssr.replace('Konten — Midas', 'Konten — Vesper')
ssr = ssr.replace('(49 kolom)', '(25 kolom)')

// --- Preview iframe with the built Vesper HTML ---
const loadingDiv = '<div class="flex h-[720px] items-center justify-center p-6 text-center lg:h-auto lg:min-h-0 lg:flex-1"><p class="max-w-md text-sm text-muted">Memuat tema Midas…</p></div>'
if (!ssr.includes(loadingDiv)) {
  throw new Error('SSR preview placeholder not found — the page markup changed')
}
const iframe = `<iframe srcdoc="${escapeAttr(builtHtml)}" style="display:block;height:720px;width:100%;border:0;background:#fff"></iframe>`
ssr = ssr.replace(loadingDiv, () => iframe)
if (ssr.includes('Midas') || ssr.includes('midas')) {
  throw new Error('Midas references left in the snapshot')
}
// The snapshot lives next to the .verify/vesper/assets symlink (created by
// scripts/verify-vesper.mjs), so the iframe's relative asset paths resolve.
writeFileSync(`${outDir}/vesper/snap-vesper.html`, ssr)
console.log('snapshot written')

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
  await page.goto(`file://${outDir}/vesper/snap-vesper.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const desktop = await page.evaluate(() => ({
    themeName: document.body.innerText.includes('Vesper'),
    kontenHeader: [...document.querySelectorAll('h3')].map(h => h.textContent).find(t => t.includes('Konten')),
    labels: [...document.querySelectorAll('label')].map(l => l.textContent),
    iframe: !!document.querySelector('iframe')
  }))
  console.log('desktop state:', JSON.stringify(desktop))
  await page.screenshot({ path: `${root}shot-vesper-editor-desktop.png` })
  console.log('wrote shot-vesper-editor-desktop.png')

  const mobile = await browser.newPage()
  await mobile.setViewport({ width: 390, height: 844 })
  await mobile.goto(`file://${outDir}/vesper/snap-vesper.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  await mobile.evaluate(() => document.querySelector('iframe')?.scrollIntoView({ block: 'start' }))
  await sleep(800)
  await mobile.screenshot({ path: `${root}shot-vesper-editor-mobile.png` })
  console.log('wrote shot-vesper-editor-mobile.png')
} finally {
  await browser.close()
}
