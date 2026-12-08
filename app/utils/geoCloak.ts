// Geo blocking (.htaccess rules) and cloaking (human redirect) for LPGen.
// Pure functions only: no Vue imports, no theme-specific field names.
// Behaviour mirrors the PHP generator (generator.php): geo_htaccess_lines,
// inject_human_redirect and request_geo.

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
