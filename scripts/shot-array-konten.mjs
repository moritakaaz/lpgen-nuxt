/**
 * Screenshot proof for the Array fix: the Konten tab of an Array-created
 * page, BEFORE (sparse state, most fields empty) vs AFTER (merged over the
 * manifest defaults, all fields filled). Uses DIAN's pool setup (title/meta/
 * description pools empty, brand/image loaded) and the REAL utils
 * (previewArrayPages, mergePageState, fieldByKey), one row per theme.
 * The Konten card is staged (same pattern as shot-theme-cards.mjs): the
 * sandboxed browser cannot hydrate the live editor, so the card mirrors
 * index.vue's Konten rendering (label + input per field) with the real
 * created page state.
 *
 * Usage: node scripts/shot-array-konten.mjs
 * Writes: shot-array-konten-before.png, shot-array-konten-after.png
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fieldByKey, mergePageState } from '../app/utils/buildTheme.ts'
import { previewArrayPages, parsePoolText } from '../app/utils/copyPool.ts'
import { parseArrayText } from '../app/utils/importExport.ts'

const root = new URL('..', import.meta.url).pathname
const themes = ['midas', 'vesper', 'aurum']
const phrase = 'slot gacor'

function loadPool(name) {
  try {
    return parsePoolText(readFileSync(`${root}public/pools/${name}`, 'utf8'))
  } catch {
    return []
  }
}
// DIAN's setup: title/meta/description pools empty.
const pools = {
  title: [],
  meta: [],
  description: [],
  brand: loadPool('210-brand.txt'),
  image: loadPool('gambar.txt')
}

function sparseArrayState(manifest, row) {
  const descField = fieldByKey(manifest, 'description') ?? fieldByKey(manifest, 'deskripsi')
  const heroField = fieldByKey(manifest, 'hero_image_url')
  const h1Field = fieldByKey(manifest, 'h1')
  const state = { title: row.title }
  if (h1Field) {
    state.h1 = row.title
  }
  if (row.meta) {
    state.meta_description = row.meta
  }
  if (row.description && descField) {
    state[descField.key] = row.description
  }
  if (row.image && heroField) {
    state.hero_image_url = row.image
  }
  return state
}

const rows = previewArrayPages(pools, parseArrayText(phrase), 0, true, 'Brand Kamu')
const row = rows[0]
const shownKeys = ['title', 'meta_description', 'description', 'h1', 'button1_text', 'button2_text', 'button1_url', 'button2_url']

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fieldRow(manifest, state, key, slug) {
  const field = fieldByKey(manifest, key)
  const label = field?.label ?? key
  const value = key === 'slug' ? slug : state[key]
  const blank = value === undefined || value === null || value === ''
  const shown = blank
    ? '<span style="color:#dc2626;font-style:italic">(kosong)</span>'
    : esc(String(value).length > 80 ? `${String(value).slice(0, 80)}…` : value)
  return `<div style="margin-bottom:12px"><label style="display:block;font-size:12px;font-weight:600;margin-bottom:3px">${esc(label)}</label>`
    + `<div style="border:1px solid ${blank ? '#fca5a5' : '#d1d5db'};border-radius:6px;padding:7px 9px;font-size:13px;background:${blank ? '#fef2f2' : '#fff'};min-height:18px">${shown}</div></div>`
}

function card(theme, manifest, state, mode) {
  const title = theme.charAt(0).toUpperCase() + theme.slice(1)
  const fields = fieldRow(manifest, state, 'slug', 'slot-gacor')
    + shownKeys.map(key => fieldRow(manifest, state, key, 'slot-gacor')).join('')
  return `<div style="background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:16px 20px;margin-bottom:20px">`
    + `<h3 style="margin:0 0 4px;font-size:14px;font-weight:700">Konten — ${title}</h3>`
    + `<p style="margin:0 0 14px;font-size:12px;color:#6b7280">Array: “${esc(phrase)}” · ${mode === 'before' ? 'sebelum perbaikan (state seadanya)' : 'sesudah perbaikan (default tema + override Array)'}</p>`
    + fields + `</div>`
}

function pageHtml(mode) {
  const sections = themes.map((theme) => {
    const manifest = JSON.parse(readFileSync(`${root}themes/${theme}/manifest.json`, 'utf8'))
    const sparse = sparseArrayState(manifest, row)
    const state = mode === 'before'
      ? { ...sparse, brand: row.brand }
      : { ...mergePageState(manifest, sparse), brand: row.brand }
    return card(theme, manifest, state, mode)
  }).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Array Konten ${mode}</title></head>`
    + `<body style="margin:0;background:#f3f4f6;font-family:system-ui,sans-serif;color:#111827">`
    + `<div style="max-width:520px;margin:0 auto;padding:20px 16px">`
    + `<h2 style="font-size:16px;margin:0 0 16px">Array-created page — Konten tab (${mode === 'before' ? 'SEBELUM' : 'SESUDAH'} perbaikan)</h2>`
    + sections + `</div></body></html>`
}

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
  for (const mode of ['before', 'after']) {
    writeFileSync(`${root}.verify/snap-array-konten-${mode}.html`, pageHtml(mode))
    const page = await browser.newPage()
    await page.setViewport({ width: 560, height: 1000 })
    await page.goto(`file://${root}.verify/snap-array-konten-${mode}.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await sleep(500)
    await page.screenshot({ path: `${root}shot-array-konten-${mode}.png`, fullPage: true })
    console.log(`shot-array-konten-${mode}.png saved`)
    await page.close()
  }
} finally {
  await browser.close()
}
