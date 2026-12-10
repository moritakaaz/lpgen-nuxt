// Geo blocking (.htaccess rules) and cloaking (human redirect) for LPGen.
// Pure functions only: no Vue imports, no theme-specific field names.
// Behaviour mirrors the PHP generator (generator.php): geo_htaccess_lines,
// inject_human_redirect and request_geo.

import { normalizeFolder } from './importExport.ts'

export type GeoMode = 'off' | 'block' | 'allow'

export interface GeoCloakSettings {
  geoMode: GeoMode
  geoCountries: string[]
  cloakOn: boolean
  cloakUrl: string
}

// Same bot list as the PHP human redirect, matched against a lowercased UA.
const BOT_PATTERN = /googlebot|google-inspectiontool|googleother|google-extended|storebot-google|apis-google|adsbot-google|mediapartners-google|feedfetcher-google|bingbot|bingpreview|slurp|duckduckbot|baiduspider|yandexbot|yandexrenderresourcesbot|facebot|facebookexternalhit|twitterbot|linkedinbot|embedly|pinterest|applebot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|ia_archiver|rogerbot|uptimerobot|lighthouse|gptbot|oai-searchbot|claudebot|perplexitybot|telegrambot|whatsapp/

export function isBotUserAgent(ua: string): boolean {
  return BOT_PATTERN.test(String(ua || '').toLowerCase())
}

export function isAbsoluteHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(String(url || '').trim())
}

/**
 * Inline redirect script for the downloaded HUMAN page only.
 * Bots (see isBotUserAgent) stay on the page; humans are sent to `url`
 * with location.replace. Returns '' when the URL is not absolute http(s).
 */
export function buildHumanRedirectScript(url: string): string {
  const target = String(url || '').trim()
  if (!isAbsoluteHttpUrl(target)) {
    return ''
  }
  return '<script data-lpgen-human-redirect>(function(){function isBot(){try{var ua=String(navigator.userAgent||"").toLowerCase();return '
    + BOT_PATTERN.source
    + '.test(ua);}catch(e){return false;}}if(isBot())return;try{window.location.replace('
    + JSON.stringify(target)
    + ');}catch(e){}})();</script>'
}

// Insert the redirect script before the last </body>; append at the end
// when the document has no body tag. Never injects twice.
export function injectHumanRedirect(html: string, url: string): string {
  const script = buildHumanRedirectScript(url)
  if (!script || html.includes('lpgen-human-redirect')) {
    return html
  }
  const pos = html.toLowerCase().lastIndexOf('</body>')
  if (pos !== -1) {
    return html.slice(0, pos) + script + html.slice(pos)
  }
  return html + script
}

// Split on non-letters, uppercase, keep valid 2-letter codes, dedupe.
export function parseCountryList(text: string): string[] {
  const list: string[] = []
  for (const part of String(text || '').split(/[^A-Za-z]+/)) {
    const code = part.toUpperCase()
    if (/^[A-Z]{2}$/.test(code) && !list.includes(code)) {
      list.push(code)
    }
  }
  return list
}

export function geoActive(mode: GeoMode, countries: string[]): boolean {
  return mode !== 'off' && parseCountryList(countries.join(' ')).length > 0
}

// .htaccess rules for one page pattern (the page slug, e.g. "toto-4d").
// Block mode forbids the listed countries; allow mode forbids every other
// country. Empty when geo is off or the list is empty.
export function geoHtaccessLines(mode: GeoMode, countries: string[], pattern: string): string[] {
  if (mode !== 'block' && mode !== 'allow') {
    return []
  }
  const list = parseCountryList(countries.join(' '))
  if (list.length === 0) {
    return []
  }
  const group = `(${list.join('|')})`
  if (mode === 'block') {
    return [
      `RewriteCond %{HTTP:CF-IPCountry} ^${group}$`,
      `RewriteRule ^${pattern}(/.*)?$ - [F,L]`,
      `RewriteCond %{ENV:GEOIP_COUNTRY_CODE} ^${group}$`,
      `RewriteRule ^${pattern}(/.*)?$ - [F,L]`
    ]
  }
  return [
    'RewriteCond %{HTTP:CF-IPCountry} ^[A-Z]{2}$',
    `RewriteCond %{HTTP:CF-IPCountry} !^${group}$`,
    `RewriteRule ^${pattern}(/.*)?$ - [F,L]`,
    'RewriteCond %{ENV:GEOIP_COUNTRY_CODE} ^[A-Z]{2}$',
    `RewriteCond %{ENV:GEOIP_COUNTRY_CODE} !^${group}$`,
    `RewriteRule ^${pattern}(/.*)?$ - [F,L]`
  ]
}

// --- Combined .htaccess for a full outputs/ export ---

// Bot list as one Apache alternation (same list as isBotUserAgent).
export function botAgentsPattern(): string {
  return BOT_PATTERN.source
}

// Mobile user agents for the AMP redirect (standard list).
const MOBILE_PATTERN = 'android|bb10|blackberry|iemobile|iphone|ipad|ipod|opera.mini|mobile|silk|fennec'

// Cloaking as server rules: humans on the page itself are sent to `url`,
// bots keep seeing the page. The AMP subpath is NOT cloaked, mirroring
// the client script, which only ships in the human HTML. Empty when off.
export function cloakingHtaccessLines(url: string, pattern: string): string[] {
  if (!isAbsoluteHttpUrl(url)) {
    return []
  }
  return [
    `RewriteCond %{HTTP_USER_AGENT} !(${botAgentsPattern()}) [NC]`,
    `RewriteRule ^${pattern}/?$ ${String(url).trim()} [R=302,L]`
  ]
}

// Mobile visitors (not bots) are sent to the page's AMP path. Empty when off.
// `target` overrides the destination, e.g. a root-level AMP path `/memek/`
// or a full URL when the AMP lives on another domain.
export function mobileAmpHtaccessLines(ampPath: string, pattern: string, target?: string): string[] {
  const dest = target || `/${pattern}/${String(ampPath || 'amp').replace(/^\/+|\/+$/g, '') || 'amp'}/`
  return [
    `RewriteCond %{HTTP_USER_AGENT} (${MOBILE_PATTERN}) [NC]`,
    `RewriteCond %{HTTP_USER_AGENT} !(${botAgentsPattern()}) [NC]`,
    `RewriteRule ^${pattern}/?$ ${dest} [R=302,L]`
  ]
}

export interface HtaccessOptions {
  geoMode: GeoMode
  geoCountries: string[]
  cloakOn: boolean
  cloakUrl: string
  mobileAmpOn: boolean
  // `slug` is the page URL path, e.g. "order". `folder` is the deployment
  // path on the server, e.g. "wp-content/directions"; it only feeds the
  // rewrite rules at the end. `ampDir` is the AMP file's directory inside
  // outputs/, e.g. "order/amp" or a custom root-level path like "slot".
  pages: Array<{ slug: string, folder?: string, ampPath: string, ampTarget?: string, ampDir?: string }>
}

// Full .htaccess for the outputs/ root, generated from the current
// settings: geo blocking, mobile AMP redirect, cloaking, trailing slash
// redirect, then the folder rewrite rules. Change a setting and the
// generated file changes with it. The rewrite rules come last on
// purpose: the redirect rules above are [R=302,L] and stop processing,
// so a redirect always fires before the request is rewritten to its
// deployed file location.
export function buildHtaccess(opts: HtaccessOptions): string {
  const lines: string[] = [
    '# LPGen .htaccess — auto-generated from the current editor settings.',
    '# Regenerate after changing geo blocking, cloaking, the mobile AMP',
    '# redirect, or any page AMP path.',
    'RewriteEngine On',
    ''
  ]
  const paths = opts.pages.map(page => page.slug).filter(Boolean)
  const group = paths.length > 0 ? `(${paths.join('|')})` : ''
  lines.push('# Geo blocking')
  const geo = group ? geoHtaccessLines(opts.geoMode, opts.geoCountries, group) : []
  lines.push(...(geo.length > 0 ? geo : ['# Geo blocking off']))
  lines.push('', '# Mobile AMP redirect')
  if (opts.mobileAmpOn && paths.length > 0) {
    for (const page of opts.pages) {
      lines.push(...mobileAmpHtaccessLines(page.ampPath, page.slug, page.ampTarget))
    }
  } else {
    lines.push('# Mobile AMP redirect off')
  }
  lines.push('', '# Cloaking: humans to the target URL, bots stay on the page')
  if (opts.cloakOn && isAbsoluteHttpUrl(opts.cloakUrl) && paths.length > 0) {
    for (const page of opts.pages) {
      lines.push(...cloakingHtaccessLines(opts.cloakUrl, page.slug))
    }
  } else {
    lines.push('# Cloaking off')
  }
  // Trailing slash redirect. A slash-less clean URL that maps to a
  // deployed directory would otherwise be rewritten to the folder path
  // first, and Apache DirectorySlash then redirects to the deployed
  // path with the slash added, exposing the folder in the address bar.
  // Redirect the clean URL to its slashed version first, before any
  // rewrite runs. Only foldered pages need this: without a folder
  // there is no deployed path to expose.
  const foldered = opts.pages.filter(page => normalizeFolder(page.folder))
  if (foldered.length > 0) {
    lines.push('', '# Trailing slash: redirect the clean URL without a slash to the slashed')
    lines.push('# version first. Without this, Apache DirectorySlash redirects to the')
    lines.push('# real deployment path and exposes the folder in the address bar.')
    const seen = new Set<string>()
    for (const page of foldered) {
      const ampPath = String(page.ampPath || 'amp').replace(/^\/+|\/+$/g, '') || 'amp'
      const underSlugDir = `${page.slug}/${ampPath}`
      // An external AMP lives on another domain, so no directory for
      // it exists here and it needs no redirect. A custom same-domain
      // AMP has its own directory; otherwise the AMP lives under the
      // slug, so its directory gets a redirect too.
      const ampDir = isAbsoluteHttpUrl(page.ampTarget ?? '')
        ? ''
        : (page.ampDir && page.ampDir !== underSlugDir ? page.ampDir : underSlugDir)
      for (const dir of [page.slug, ampDir]) {
        if (dir && !seen.has(dir)) {
          seen.add(dir)
          lines.push(`RewriteRule ^${dir}$ /${dir}/ [R=301,L]`)
        }
      }
    }
  }
  lines.push('', '# Custom deployment path: map the clean slug URL to the')
  lines.push('# deployed file location. The URL stays slug only.')
  if (foldered.length === 0) {
    lines.push('# No custom deployment folders')
  } else {
    for (const page of foldered) {
      const folder = normalizeFolder(page.folder)
      // Prefix rule, not an exact match: subpaths such as /faq/sitemap.xml
      // and /faq/amp/ live under the page folder on the server too, so the
      // rule must cover them. The (/.*)? group keeps it from matching a
      // different slug that shares the prefix, e.g. /faq123.
      lines.push(`RewriteRule ^${page.slug}(/.*)?$ /${folder}/${page.slug}$1 [L]`)
      // A custom same-domain AMP URL lives at its own path, not under the
      // slug, and the folder is the deployment path for everything the page
      // owns, so it needs its own rewrite into the folder. Under-slug AMP
      // is already covered by the page prefix rule above, and an external
      // AMP stays under-slug in the ZIP, so neither needs a rule here.
      const ampPath = String(page.ampPath || 'amp').replace(/^\/+|\/+$/g, '') || 'amp'
      const underSlugDir = `${page.slug}/${ampPath}`
      if (page.ampDir && page.ampDir !== underSlugDir) {
        lines.push(`RewriteRule ^${page.ampDir}(/.*)?$ /${folder}/${page.ampDir}$1 [L]`)
      }
    }
  }
  return lines.join('\n') + '\n'
}
