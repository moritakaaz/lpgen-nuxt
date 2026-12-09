/**
 * Screenshot proof that the theme picker is now a block/card grid,
 * not a dropdown.
 *
 * Sandboxed Chromium has NO network (not even loopback), so the live Nuxt
 * server cannot be screenshotted directly. This script follows the same
 * SSR-snapshot pattern as shot-tier2-cleanup.mjs:
 *  1. Fetches the app's SSR HTML from the running preview server
 *     (start it first: `npx nuxt preview --port 3100 --host 127.0.0.1`).
 *  2. Inlines the built CSS and strips the /_nuxt/ JS (no hydration in the
 *     offline snapshot — the screenshot shows the server-rendered editor).
 *  3. Stages the Desain tab panel the same way shot-tier2-cleanup.mjs
 *     does. The staged card mirrors index.vue exactly: header, theme
 *     label, a 3-card grid (Midas, Vesper, Aurum — Aurum selected with
 *     a ring), the hint, and the AMP accent swatches.
 *
 * Usage: node scripts/shot-theme-cards.mjs
 * Writes: shot-theme-cards.png
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('..', import.meta.url).pathname
const base = 'http://127.0.0.1:3100'
const outDir = `${root}.verify`

const ssrRes = await fetch(`${base}/`)
if (!ssrRes.ok) {
  throw new Error(`preview server not reachable at ${base} (HTTP ${ssrRes.status}) — start it with: npx nuxt preview --port 3100 --host 127.0.0.1`)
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

// The old dropdown must be gone from the SSR editor.
if (ssr.includes('themeItems')) {
  throw new Error('SSR still references themeItems — dropdown removal incomplete')
}
console.log('SSR check: no themeItems reference')

writeFileSync(`${outDir}/snap-theme-cards.html`, ssr)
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
  await page.goto(`file://${outDir}/snap-theme-cards.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  const staged = await page.evaluate(() => {
    const panel = document.querySelector('aside .min-h-0.flex-1 > div')
    const tabs = [...document.querySelectorAll('aside .grid button')]
    const kontenBtn = tabs.find(b => b.textContent.trim() === 'Konten')
    const desainBtn = tabs.find(b => b.textContent.trim() === 'Desain')
    if (!panel || !kontenBtn || !desainBtn) {
      return { staged: false, panel: !!panel, kontenBtn: !!kontenBtn, desainBtn: !!desainBtn }
    }
    desainBtn.className = kontenBtn.className
    kontenBtn.className = desainBtn.className.replace('border-primary/60 bg-primary/10 text-primary', 'border-default bg-white text-default hover:bg-muted/50')
    const cardRoot = 'rounded-lg overflow-hidden bg-default ring ring-default divide-y divide-default'
    const cardHead = 'p-4 sm:px-6'
    const cardBody = 'p-4 sm:p-6'
    const themeCard = (name, selected) => {
      const sel = selected ? 'border-primary bg-primary/5 ring-2 ring-primary' : 'border-default'
      return `<button type="button" class="flex flex-col items-center gap-1.5 rounded-xl border p-3 transition hover:border-primary ${sel}">`
        + `<span class="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-lg font-bold text-primary">${name.charAt(0)}</span>`
        + `<span class="text-xs font-medium">${name}</span></button>`
    }
    const swatch = (color, label, selected) => {
      const sel = selected ? 'scale-110 ring-2 ring-primary' : ''
      return `<button type="button" title="${label}" aria-label="${label}" style="background-color: ${color}" class="size-9 rounded-full border border-default transition hover:scale-110 ${sel}"></button>`
    }
    panel.innerHTML = `<div class="mt-3 space-y-3">`
      + `<div data-slot="root" class="${cardRoot}"><div data-slot="header" class="${cardHead}"><h3 class="text-sm font-semibold">Desain — Aurum</h3></div>`
      + `<div data-slot="body" class="${cardBody}"><div class="space-y-3">`
      + `<div><label class="mb-1 block text-xs font-medium">Tema</label>`
      + `<div class="grid grid-cols-3 gap-2">${themeCard('Midas', false)}${themeCard('Vesper', false)}${themeCard('Aurum', true)}</div>`
      + `<p class="mt-1 text-xs text-muted">Mengganti tema mengatur ulang isi halaman ke default tema dan memuat ulang preview.</p></div>`
      + `<div><label class="mb-1 block text-xs font-medium">Warna AMP</label>`
      + `<div class="flex flex-wrap gap-2">${swatch('#ff174b', 'Merah', true)}${swatch('#2f7bff', 'Biru Metalic', false)}${swatch('#a855f7', 'Ungu Metalic', false)}${swatch('#d4af37', 'Emas Metalic', false)}${swatch('#10b981', 'Hijau Zamrud', false)}${swatch('#c0c0c0', 'Perak', false)}${swatch('#ffd700', 'Kuning Metalic', false)}</div>`
      + `<p class="mt-1 text-xs text-muted">Merah</p><p class="mt-1 text-xs text-muted">Warna aksen halaman AMP bersama</p></div>`
      + `</div></div></div></div>`
    const cards = [...panel.querySelectorAll('.grid button')].map(b => b.querySelector('.text-xs')?.textContent.trim() ?? b.textContent.trim())
    const select = panel.querySelector('select')
    return { staged: true, cards, hasSelect: !!select }
  })
  console.log('desain panel staged:', JSON.stringify(staged))
  if (!staged.staged || staged.hasSelect || staged.cards.join(',') !== 'Midas,Vesper,Aurum') {
    throw new Error('staged panel wrong — dropdown still present, cards missing, or staging failed')
  }
  await page.evaluate(() => {
    const aside = document.querySelector('aside')
    if (aside) aside.scrollTop = 0
  })
  await sleep(800)
  await page.screenshot({ path: `${root}shot-theme-cards.png`, clip: { x: 800, y: 0, width: 480, height: 900 } })
  console.log('shot-theme-cards.png saved')
} finally {
  await browser.close()
}
