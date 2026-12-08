/**
 * Verify the custom folder placement (Feature 4) and robots.txt (Feature 5).
 * Imports the REAL utils (app/utils/importExport.ts, app/utils/zipExport.ts,
 * app/utils/geoCloak.ts, app/utils/buildTheme.ts) via Node type-stripping,
 * checks folder normalization and guards, nested ZIP placement with
 * depth-correct assetBase, foldered canonical and sitemap URLs, .htaccess
 * rules on the full path, root-level AMP placement still working for a
 * foldered page, robots.txt in the ZIP with the right Sitemap line, and the
 * Folder input plus robots.txt card with its merge warning in the editor.
 *
 * Usage: node scripts/verify-folder-robots.mjs
 */
import { readFileSync } from 'node:fs'
import { normalizeFolder, pagePath } from '../app/utils/importExport.ts'
import { buildRobotsTxt, buildOutputsZip, globalSitemapXml, pageSitemapXml } from '../app/utils/zipExport.ts'
import { buildHtaccess } from '../app/utils/geoCloak.ts'
import { canonicalUrlFor, ampPlacementFor } from '../app/utils/buildTheme.ts'
import JSZip from 'jszip'

const root = new URL('..', import.meta.url).pathname

const results = {}
const check = (name, ok, detail = '') => {
  results[name] = { ok: Boolean(ok), detail }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

// normalizeFolder cases
check('folder: empty', normalizeFolder('') === '')
check('folder: undefined', normalizeFolder(undefined) === '')
check('folder: plain', normalizeFolder('promo') === 'promo')
check('folder: leading/trailing slashes', normalizeFolder('/promo/') === 'promo')
check('folder: nested a/b/c', normalizeFolder('a/b/c') === 'a/b/c')
check('folder: double slashes + dots', normalizeFolder('//a//b//') === 'a/b')
check('folder: .. segments dropped', normalizeFolder('../promo/../order') === 'promo/order')
check('folder: only .. falls back to root', normalizeFolder('../..') === '')
check('folder: only dots falls back to root', normalizeFolder('./.') === '')
check('folder: spaces trimmed', normalizeFolder('  promo / order  ') === 'promo/order')
check('pagePath: root', pagePath('order', '') === 'order')
check('pagePath: foldered', pagePath('order', '/promo/') === 'promo/order')
check('pagePath: nested', pagePath('order', 'a/b/c') === 'a/b/c/order')

// canonical + sitemap
check('canonical: foldered', canonicalUrlFor({ domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: pagePath('order', 'promo'), assetBase: '' }) === 'https://brandkamu.id/promo/order/')
const pages = [
  { slug: 'order', folder: 'promo', brand: 'Brand Kamu', state: {} },
  { slug: 'toto-4d', brand: 'Brand Kamu', state: {} }
]
const gs = globalSitemapXml(pages, 'https://brandkamu.id/')
check('sitemap: global has foldered canonical', gs.includes('<loc>https://brandkamu.id/promo/order/</loc>'))
check('sitemap: global has foldered AMP', gs.includes('<loc>https://brandkamu.id/promo/order/amp/</loc>'))
check('sitemap: global keeps root page', gs.includes('<loc>https://brandkamu.id/toto-4d/</loc>'))
const ps = pageSitemapXml(pages[0], 'https://brandkamu.id/')
check('sitemap: per-page foldered', ps.includes('<loc>https://brandkamu.id/promo/order/</loc>') && ps.includes('<loc>https://brandkamu.id/promo/order/amp/</loc>'))

// htaccess
const ht = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/', mobileAmpOn: true, pages: [{ slug: 'order', path: 'promo/order', ampPath: 'amp' }, { slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: geo group has full path', ht.includes('(promo/order|toto-4d)') && ht.includes('RewriteRule ^(promo/order|toto-4d)(/.*)?$ - [F,L]'))
check('htaccess: mobile rule matches full path', ht.includes('RewriteRule ^promo/order/?$ /promo/order/amp/ [R=302,L]'))
const mobileCond = ht.split('\n').find(l => l.startsWith('RewriteCond %{HTTP_USER_AGENT} (android'))
const mobilePattern = mobileCond ? mobileCond.slice(mobileCond.indexOf('(') + 1, mobileCond.indexOf(')')) : ''
check('htaccess: mobile pattern has no literal space', mobilePattern !== '' && !mobilePattern.includes(' '))
check('htaccess: mobile pattern uses opera.mini', ht.includes('opera.mini') && !ht.includes('opera mini'))
check('htaccess: cloak rule matches full path', ht.includes('RewriteRule ^promo/order/?$ https://tujuan.example/ [R=302,L]'))
const htOld = buildHtaccess({ geoMode: 'block', geoCountries: ['ID'], cloakOn: false, cloakUrl: '', mobileAmpOn: true, pages: [{ slug: 'toto-4d', ampPath: 'amp' }] })
check('htaccess: no-path pages still work', htOld.includes('RewriteRule ^toto-4d/?$ /toto-4d/amp/ [R=302,L]'))

// robots
check('robots: exact content', buildRobotsTxt('https://brandkamu.id') === 'User-agent: *\nAllow: /\n\nSitemap: https://brandkamu.id/sitemap.xml\n', JSON.stringify(buildRobotsTxt('https://brandkamu.id')))
check('robots: trailing slash domain trimmed', buildRobotsTxt('https://brandkamu.id/').includes('Sitemap: https://brandkamu.id/sitemap.xml'))

// ampPlacementFor with a foldered slug
const place = ampPlacementFor({}, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'promo/order', assetBase: '', ampPath: 'amp' })
check('amp: under-folder placement', place.dir === 'promo/order/amp' && place.target === '/promo/order/amp/', JSON.stringify(place))
const rootPlace = ampPlacementFor({ amphtml: 'https://brandkamu.id/memek/' }, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'promo/order', assetBase: '', ampPath: 'amp' })
check('amp: root-level AMP still works for foldered page', rootPlace.dir === 'memek' && rootPlace.target === '/memek/', JSON.stringify(rootPlace))
const extPlace = ampPlacementFor({ amphtml: 'https://amp.contoh.id/x/' }, { domainDasar: 'https://brandkamu.id', domainTujuan: '', slug: 'promo/order', assetBase: '', ampPath: 'amp' })
check('amp: external AMP keeps under-folder placement', extPlace.dir === 'promo/order/amp' && extPlace.external === true, JSON.stringify(extPlace))

// ZIP with real midas theme
const manifest = JSON.parse(readFileSync(`${root}themes/midas/manifest.json`, 'utf8'))
const template = readFileSync(`${root}themes/midas/template.html`, 'utf8')
const amp = readFileSync(`${root}themes/midas/amp.html`, 'utf8')
const pageState = {}
for (const field of manifest.fields) {
  if (field.default !== undefined) pageState[field.key] = JSON.parse(JSON.stringify(field.default))
}
pageState.brand = 'Brand Kamu'
const zipPages = [
  { slug: 'order', folder: 'promo', brand: 'Brand Kamu', state: pageState },
  { slug: 'deep', folder: 'a/b', brand: 'Brand Kamu', state: pageState },
  { slug: 'toto-4d', brand: 'Brand Kamu', state: pageState },
  { slug: 'rootamp', folder: 'promo', brand: 'Brand Kamu', state: { ...pageState, amphtml: 'https://brandkamu.id/memek/' } }
]
const result = await buildOutputsZip({
  templateHtml: template, ampHtml: amp, manifest, pages: zipPages,
  domainBase: 'https://brandkamu.id', domainTujuan: 'https://tujuan.example',
  geoMode: 'block', geoCountries: ['ID'], cloakOn: true, cloakUrl: 'https://tujuan.example/',
  mobileAmpOn: true, internalLinksOn: true, internalLinkCount: 2,
  assetFiles: ['placeholder-phone.jpg'],
  fetchAsset: async () => new TextEncoder().encode('fake-asset').buffer
})
const zip = await JSZip.loadAsync(await result.blob.arrayBuffer())
const files = Object.keys(zip.files)
const expect = [
  'outputs/promo/order/index.html', 'outputs/promo/order/amp/index.html', 'outputs/promo/order/sitemap.xml',
  'outputs/a/b/deep/index.html', 'outputs/a/b/deep/amp/index.html', 'outputs/a/b/deep/sitemap.xml',
  'outputs/toto-4d/index.html', 'outputs/toto-4d/amp/index.html', 'outputs/toto-4d/sitemap.xml',
  'outputs/promo/rootamp/index.html', 'outputs/memek/index.html', 'outputs/promo/rootamp/sitemap.xml',
  'outputs/sitemap.xml', 'outputs/robots.txt', 'outputs/.htaccess', 'outputs/assets/placeholder-phone.jpg'
]
check('zip: all expected files present', expect.every(f => files.includes(f)), files.join(', '))
check('zip: no stale root placements', !files.includes('outputs/order/index.html') && !files.includes('outputs/deep/index.html'))
const html1 = await zip.file('outputs/promo/order/index.html').async('string')
check('zip: 1-folder page assetBase ../../assets/', html1.includes('../../assets/placeholder-phone.jpg'), 'assetBase depth 1 folder')
check('zip: 1-folder canonical', html1.includes('https://brandkamu.id/promo/order/'))
const html2 = await zip.file('outputs/a/b/deep/index.html').async('string')
check('zip: 2-folder page assetBase ../../../assets/', html2.includes('../../../assets/placeholder-phone.jpg'))
const amp1 = await zip.file('outputs/promo/order/amp/index.html').async('string')
check('zip: foldered AMP assetBase ../../../assets/', amp1.includes('../../../assets/placeholder-phone.jpg'))
const ampRoot = await zip.file('outputs/memek/index.html').async('string')
check('zip: root AMP for foldered page uses ../assets/', ampRoot.includes('../assets/placeholder-phone.jpg') && !ampRoot.includes('../../assets/'))
const htmlRoot = await zip.file('outputs/toto-4d/index.html').async('string')
check('zip: root page assetBase unchanged ../assets/', htmlRoot.includes('../assets/placeholder-phone.jpg') && !htmlRoot.includes('../../assets/placeholder-phone.jpg'))
check('zip: related links use full path', html1.includes('href="/a/b/deep/"') || html1.includes('href="/toto-4d/"'), 'related block present')
const zipSitemap = await zip.file('outputs/sitemap.xml').async('string')
check('zip: global sitemap foldered URLs', zipSitemap.includes('<loc>https://brandkamu.id/promo/order/</loc>') && zipSitemap.includes('<loc>https://brandkamu.id/a/b/deep/</loc>') && zipSitemap.includes('<loc>https://brandkamu.id/memek/</loc>'))
const zipPageSitemap = await zip.file('outputs/promo/order/sitemap.xml').async('string')
check('zip: per-page sitemap foldered', zipPageSitemap.includes('<loc>https://brandkamu.id/promo/order/</loc>'))
const zipRobots = await zip.file('outputs/robots.txt').async('string')
check('zip: robots.txt in ZIP matches builder', zipRobots === buildRobotsTxt('https://brandkamu.id'), JSON.stringify(zipRobots))
const zipHt = await zip.file('outputs/.htaccess').async('string')
check('zip: htaccess full paths', zipHt.includes('RewriteRule ^promo/order/?$ /promo/order/amp/ [R=302,L]') && zipHt.includes('RewriteRule ^promo/rootamp/?$ /memek/ [R=302,L]') && zipHt.includes('RewriteRule ^a/b/deep/?$ /a/b/deep/amp/ [R=302,L]'))
check('zip: htaccess geo group full paths', zipHt.includes('(promo/order|a/b/deep|toto-4d|promo/rootamp)'))

// editor wiring (grep)
const editor = readFileSync(`${root}app/pages/index.vue`, 'utf8')
check('editor: Folder input next to Slug', editor.includes('v-model="folder"'))
check('editor: robots card + copy action', editor.includes('robotsTxtContent') && editor.includes('copyRobotsTxt') && editor.includes('jangan timpa file itu'))
check('editor: draft saves folder', editor.includes('folder: page.folder') && editor.includes('entry.folder = normalizeFolder(folder.value)'))
check('editor: Generate tab shows same builder content', editor.includes('buildRobotsTxt(domainBase.value)'))
check('editor: sidebar shows full path', editor.includes('pagePath(page.slug, page.folder)'))

const failed = Object.values(results).filter(r => !r.ok)
console.log(`\n${Object.keys(results).length - failed.length}/${Object.keys(results).length} checks passed.`)
if (failed.length) {
  process.exit(1)
}
