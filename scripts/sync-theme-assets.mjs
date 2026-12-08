/**
 * Sync theme files into `public/` so the preview (dev and production
 * build) can serve them. Source of truth stays `themes/<slug>/`;
 * `public/themes/<slug>/` is a generated copy — do not edit it by hand.
 * Run via the `predev` / `prebuild` npm hooks.
 *
 * Copied per theme: template.html + amp.html + bot.html (fetched at runtime by the
 * theme loader) and the whole assets/ folder (served to the preview).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const themesDir = join(root, 'themes')
const publicThemesDir = join(root, 'public', 'themes')

for (const slug of readdirSync(themesDir, { withFileTypes: true })) {
  if (!slug.isDirectory()) {
    continue
  }
  const themeDir = join(themesDir, slug.name)
  const destDir = join(publicThemesDir, slug.name)
  mkdirSync(destDir, { recursive: true })
  for (const file of ['template.html', 'amp.html', 'bot.html', 'manifest.json']) {
    const src = join(themeDir, file)
    if (existsSync(src)) {
      cpSync(src, join(destDir, file))
    }
  }
  const srcAssets = join(themeDir, 'assets')
  if (existsSync(srcAssets)) {
    const destAssets = join(destDir, 'assets')
    rmSync(destAssets, { recursive: true, force: true })
    cpSync(srcAssets, destAssets, { recursive: true })
    const assetFiles = []
    const walk = (dir, prefix) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          walk(join(dir, entry.name), rel)
        } else if (entry.isFile()) {
          assetFiles.push(rel)
        }
      }
    }
    walk(srcAssets, '')
    writeFileSync(join(destDir, 'assets.json'), `${JSON.stringify(assetFiles.sort(), null, 2)}\n`)
    console.log(`[sync-theme-assets] themes/${slug.name}/ -> public/themes/${slug.name}/ (template + amp + assets + ${assetFiles.length} files in assets.json)`)
  }
}
