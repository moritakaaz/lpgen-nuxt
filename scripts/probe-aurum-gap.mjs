// Focused probe: popular-games right side + download-apk section visibility.
import { createRequire } from 'node:module'

const root = new URL('..', import.meta.url).pathname
const require = createRequire(import.meta.url)
const puppeteer = require('/home/hatch/workspace/.shot/node_modules/puppeteer-core')

const browser = await puppeteer.launch({
  executablePath: '/opt/hatch/bin/hatch-chromium-sandbox',
  headless: 'new', pipe: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions', '--no-first-run', '--force-device-scale-factor=1']
})
const sleep = ms => new Promise(r => setTimeout(r, ms))
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 900 })
  await page.goto(`file://${root}.verify/aurum/aurum-probe.html`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(2500)
  await page.evaluate(() => window.closePopup && window.closePopup())
  await sleep(800)
  const info = await page.evaluate(() => {
    const vis = (el) => {
      if (!el) return 'missing'
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top + scrollY) }
    }
    const pop = document.querySelector('.popular-games')
    const right = pop?.querySelector('[data-section="right"]')
    const left = pop?.querySelector('[data-section="left"]')
    const apk = document.querySelector('.download-apk-container')
    const imgState = (sel) => {
      const el = document.querySelector(sel)
      if (!el) return 'missing'
      return { src: (el.currentSrc || el.src || '').slice(-70), complete: el.complete, natW: el.naturalWidth }
    }
    return {
      popularGames: vis(pop),
      left: vis(left),
      right: vis(right),
      rightChildren: right ? right.children.length : 0,
      rightText: right ? right.textContent.replace(/\s+/g, ' ').trim().slice(0, 150) : 'missing',
      rightImgs: right ? [...right.querySelectorAll('img')].length : 0,
      rightImgsLoaded: right ? [...right.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth > 0).length : 0,
      rightSlick: right ? right.querySelector('.slick-slider, .slick-initialized')?.className || 'no-slick' : 'missing',
      apk: vis(apk),
      apkBg: apk ? getComputedStyle(apk).backgroundImage.slice(0, 120) : 'missing',
      apkPhone: imgState('.download-apk img'),
      apkQr: imgState('.download-apk-qr-code img'),
      apkText: apk ? apk.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : 'missing',
      // what is between popular-games bottom and footer top?
      gapProbe: (() => {
        const f = document.querySelector('footer, .footer, #footer')
        const pg = pop?.getBoundingClientRect()
        const fr = f?.getBoundingClientRect()
        return { popBottom: pg ? Math.round(pg.bottom + scrollY) : 0, footerTop: fr ? Math.round(fr.top + scrollY) : 0 }
      })()
    }
  })
  console.log(JSON.stringify(info, null, 2))
} finally {
  await browser.close()
}
