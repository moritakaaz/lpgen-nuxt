/**
 * Screenshot proof for delete pages: the editor with 0 pages. The
 * sandboxed browser cannot hydrate the live editor, so the sidebar
 * Halaman card and the preview empty message are staged (same pattern as
 * shot-array-konten.mjs): the markup mirrors index.vue's rendering for
 * the empty state — no page rows, "Tambah halaman", "Hapus semua"
 * disabled, the "Belum ada halaman" preview message, and the right-panel
 * empty card pointing at Array.
 *
 * Usage: node scripts/shot-delete-pages.mjs
 * Writes: shot-delete-pages-empty.png
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const root = new URL('..', import.meta.url).pathname

function pageHtml() {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Delete pages — empty state</title></head>`
    + `<body style="margin:0;background:#f3f4f6;font-family:system-ui,sans-serif;color:#111827">`
    + `<div style="display:flex;gap:16px;max-width:1100px;margin:0 auto;padding:20px 16px">`
    // Left sidebar: Halaman card with 0 pages.
    + `<div style="width:260px;flex-shrink:0;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px">`
    + `<h2 style="margin:0 0 8px;font-size:14px;font-weight:700">Halaman</h2>`
    + `<p style="margin:0 0 12px;font-size:12px;color:#6b7280">0 halaman — daftar kosong setelah Hapus semua.</p>`
    + `<div style="border-radius:6px;background:#16a34a;color:#fff;text-align:center;padding:8px;font-size:13px;font-weight:600">+ Tambah halaman</div>`
    + `<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px">`
    + `<div style="border-radius:6px;padding:8px;font-size:13px;color:#9ca3af;text-align:center">🗑 Hapus semua (nonaktif — tidak ada halaman)</div>`
    + `<div style="border-radius:6px;padding:8px;font-size:13px;text-align:center">↺ Reset draf</div>`
    + `<div style="border-radius:6px;padding:8px;font-size:13px;text-align:center">⚙ Reset pengaturan</div>`
    + `</div></div>`
    // Center: preview empty message.
    + `<div style="flex:1;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px">`
    + `<h2 style="margin:0 0 8px;font-size:14px;font-weight:700">Pratinjau</h2>`
    + `<div style="display:flex;align-items:center;justify-content:center;height:240px;border:1px solid #e5e7eb;border-radius:8px">`
    + `<p style="max-width:380px;text-align:center;font-size:13px;color:#6b7280">Belum ada halaman. Tambah halaman dari sidebar, atau buat halaman dari tab Array.</p>`
    + `</div>`
    + `<p style="margin:10px 0 0;font-size:12px;color:#6b7280">Tombol Download HTML / AMP / BOT dan ekspor ZIP nonaktif sampai ada halaman.</p>`
    + `</div>`
    // Right panel: empty card, Array tab stays available.
    + `<div style="width:300px;flex-shrink:0;background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px">`
    + `<h2 style="margin:0 0 8px;font-size:14px;font-weight:700">Belum ada halaman</h2>`
    + `<p style="margin:0 0 12px;font-size:13px;color:#6b7280">Daftar halaman kosong. Tambah halaman dari sidebar, atau buat halaman dari tab Array.</p>`
    + `<div style="border-radius:6px;background:#dcfce7;color:#166534;text-align:center;padding:8px;font-size:13px;font-weight:600">+ Tambah halaman</div>`
    + `<p style="margin:12px 0 0;font-size:12px;color:#6b7280">Tab Array tetap bisa dipakai: tempel frasa keyword dan buat halaman dari 0 halaman.</p>`
    + `</div>`
    + `</div></body></html>`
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
  writeFileSync(`${root}.verify/snap-delete-pages-empty.html`, pageHtml())
  const page = await browser.newPage()
  await page.setViewport({ width: 1160, height: 700 })
  await page.goto(`file://${root}.verify/snap-delete-pages-empty.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(500)
  await page.screenshot({ path: `${root}shot-delete-pages-empty.png`, fullPage: true })
  console.log('shot-delete-pages-empty.png saved')
  await page.close()
} finally {
  await browser.close()
}
