# TASKS.md

Purpose. This file tracks active work for lpgen-nuxt.
Read when. You start work or you want to know what is done and what is left.
Do not read when. You only need one spec. Open that spec directly instead.

## Active

- Add page and delete page. The add button has no handler and pages are hardcoded. No delete button exists yet. Status. Draft.
- AMP game images and logo. Six game GIFs and logo.png are missing from Midas assets, so the game cards render empty. The AMP logo is still a hardcoded asset path, not a placeholder. Status. Draft.
- CSV import and export. The buttons exist but have no handlers. Status. TBD.
- Sitemap import. The buttons exist but have no handlers. Status. TBD.
- Reset draft, reset settings, and restore backup. The buttons exist but have no handlers. Status. TBD.
- Geo blocking and cloaking. Kept in the PHP version. Not built in Nuxt yet. Status. TBD.
- Sitemap generator. Not built in Nuxt yet. Status. TBD.
- BOT version. The tab exists but no bot.html is in the theme. Status. TBD.
- Array tab. Keyword spreading from array.txt is a placeholder only. Status. TBD.
- Draft persistence. Edits live in memory only. A refresh loses them. Status. TBD.
- Image upload. Fields take URLs only. No file upload yet. Status. TBD.
- Full ZIP export. Downloads are single HTML or AMP files. No full zip with assets yet. Status. TBD.
- Guide, settings, and Fit buttons. Visible but not wired. Status. TBD.

## Done

- Layout prototype. Nuxt plus Nuxt UI shell that mirrors the old editor. Status. Done.
- Midas theme and AMP integration. First manifest theme with 42 fields and the new AMP page. Status. Done.
- Light mode only. The app never follows the system dark preference. Status. Done.
- Google Analytics field. A gtag ID field in the SEO tab. Empty means the analytics block is omitted from the built AMP. Status. Done.
- Bun migration. The project uses Bun with bun.lock. Status. Done.
- Markflow init. Docs started with the minimal template. Status. Done.
