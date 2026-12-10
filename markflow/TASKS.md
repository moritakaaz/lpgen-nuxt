# TASKS.md

Purpose. This file tracks active work for lpgen-nuxt.
Read when. You start work or you want to know what is done and what is left.
Do not read when. You only need one spec. Open that spec directly instead.

## Active

- Image upload. Fields take URLs only. No file upload yet. Status. TBD.
- Vesper theme name. Vesper is a provisional name. DIAN confirms it or picks a new one. Status. TBD.
- Aurum theme name. Aurum is a provisional name. DIAN confirms it or picks a new one. Status. TBD.
- Midas AMP logo size. The logo uses object fit contain in a 180 by 46 box, so it renders small with empty side space. Making it bigger needs a box or logo change. Status. TBD.
- SEO pack. The Brief SERP and Cluster tools are undecided. Status. TBD.
- CI green. CI runs on push, but no green run is confirmed yet. Status. TBD.
- AMP URL bug. The generated amphtml href showed "slot-gacor" instead of the custom URL AMP value on Vesper and Midas pages. Aurum was correct. The fix landed 2026-12-10. A bare word in the amphtml field now falls back to the under-slug AMP URL, and exports save the live editor state first. Status. Done.
- AMP accent live click test. DIAN clicks one accent swatch in the Desain tab on his dev server to confirm the live binding works. Status. TBD.
- Aurum home-desktop.js repair. The bundle is corrupt and never runs. Carousels, scrolling tabs, and prev/next buttons stay dead. DIAN decides whether a true repair is worth it. Status. TBD.
- Vesper button wiring. Vesper ignores button1_text and button2_text. LOGIN and DAFTAR are hardcoded. DIAN decides whether to wire them. Status. TBD.
- Midas AMP accent. Midas AMP colors are hardcoded blue. Tokenising them for the accent picker is undecided. Status. TBD.
- ZIP collision warning. Two pages can write the same outputs path and JSZip overwrites silently. A warning is only an idea so far. Status. TBD.
- Gitignore for verify outputs. .verify and shot-*.png are not in .gitignore, so they can be committed by accident. Adding them is unapproved. Status. TBD.
- Pool ZIP install. DIAN extracts lpgen-nuxt-pools-300.zip into public and deletes the old 210 pool files. His editor still shows 0 for the title, meta, and description pools. Status. TBD.
- Brand pool install. DIAN installs 205-brand.txt as the brand pool. His editor still shows 210 brands. Status. TBD.

## Done

- Layout prototype. Nuxt plus Nuxt UI shell that mirrors the old editor. Status. Done.
- Midas theme and AMP integration. First manifest theme with the new AMP page. Status. Done.
- Vesper theme integration. Second theme with a FAQ section and no own AMP. It uses the shared AMP fallback. Status. Done.
- Shared AMP fallback. One AMP template serves themes without their own AMP. Status. Done.
- Shared AMP red redesign. DIAN's cyber red design, tokenised for every theme. Status. Done.
- Light mode only. The app never follows the system dark preference. Status. Done.
- Google Analytics field. A gtag ID field in the SEO tab. Empty means the analytics block is omitted from the built AMP. Status. Done.
- Bun migration. The project uses Bun with bun.lock. Status. Done.
- Markflow init. Docs started with the minimal template. Status. Done.
- Add and delete page. Pages are added from manifest defaults and deleted with a two step confirm. Status. Done. Amended 2026-12-10. The last page can be deleted, and a Hapus semua button deletes all pages with the same two step confirm. A 0-page list is allowed, so Array can start from 0 pages.
- Draft persistence. Edits autosave to localStorage with a backup copy. Status. Done.
- Geo blocking and cloaking. Region blocking by country code and a human redirect. Status. Done.
- Sitemap generator. A global sitemap plus a sitemap per page. Status. Done.
- BOT version. A light semantic page for crawlers. It reads FAQ fields. Status. Done.
- Array tab. Phrases from array.txt become pages. Status. Done.
- CSV and sitemap import and export. Pages move in and out as CSV or sitemap text. Status. Done. Amended 2026-12-09. CSV import and export were removed. Sitemap text import stays.
- Full ZIP export. One zip holds outputs per page with HTML, AMP, sitemap, shared assets, and a generated .htaccess. Status. Done.
- AMP custom path and root level AMP. Each page can set its own AMP folder. A same domain custom AMP URL places the AMP file at that path. Status. Done.
- Toast feedback. Download actions show a toast at the top right for 8 seconds. Generate Sekarang is gone, so it no longer toasts. Toasts still stack. Status. Done.
- AMP game images and logo placeholder. Six game GIFs ship as theme assets. The AMP logo uses a placeholder token. Status. Done. Superseded by the Game images load from the CDN entry below. The six GIFs no longer ship as theme assets.
- Object fit attributes on amp-img. Hero and game images use object fit cover attributes. Logos use object fit contain attributes. Status. Done.
- Hero phone placeholder. All three themes default the hero to the phone placeholder image. Status. Done.
- Font Awesome nav icons on shared AMP. The bottom nav uses the same Font Awesome icons as Midas. Status. Done.
- Vesper game list and shine hover. Vesper shows the six game GIFs. Game cards have a lift, glow, and shine sweep on hover. Status. Done.
- Reset draft, reset settings, and restore backup. The controls work from the draft keys. Status. Done.
- Markflow docs sync. PRD, architecture, tasks, and specs match the current code. Status. Done.
- Copy pool and spintax. Five pools with {a|b|c} spintax. Array pages take the next variant and spin it once. Spun copy is identical in LP and AMP. Status. Done.
- Internal links. Halaman Terkait block with 5 circular links per page, injected before the body close in HTML, BOT, and AMP. Toggle defaults off. Status. Done.
- Description pool field. All three themes declare a description field after meta_description, and the opening article paragraph is tokenised to {{description}}. Array pages fill it from the description pool, spun once. Status. Done.
- {keyword} placeholder in pool lines. The Array phrase replaces {keyword} in the title, meta, and description pools before spintax runs. Status. Done.
- Styled Halaman Terkait block. The human and BOT block is a dark card with a gold top border through inline styles. The AMP block has no inline style and uses .lpgen-related rules in the AMP stylesheet. Status. Done.
- Custom folder placement. Each page can set a folder. The ZIP places it at outputs/folder/slug with depth correct asset paths. Canonical, sitemap, related links, and .htaccess rules use the full path. A bad folder falls back to root. Status. Done. Superseded by the Folder semantics correction below. The old model made the folder part of the URL, which was a logic flaw. The slug alone denotes the page.
- robots.txt generator. The ZIP holds a robots.txt with a Sitemap line for the domain sitemap. The Generate tab shows the same file with a Copy button and a merge warning. Status. Done.
- Related anchor brand fix. A {brand} placeholder in a linked page title resolves to the target page own brand in the anchor. A leftover {keyword} resolves to the target slug as words. The fix covers human, BOT, and AMP in the preview and the ZIP. Status. Done.
- H1 from pool title. Array pages with pools on set the H1 to the same spun title as the title field. Title and H1 stay editable on their own afterwards. Status. Done.
- Field spintax. Any text or textarea field with {a|b|c} spins once per page at build time, seeded by slug and field key, so LP, AMP, and BOT agree. Status. Done.
- FAQ variation. Vesper FAQ answers vary per page through field spintax in the answer fields. No new pool file. Status. Done.
- Alt text from keyword and brand. Game alts read "<game> - <keyword> di <brand>". Hero and popup banner alts carry the brand and the keyword. Status. Done.
- Pools expanded to 300 lines. The title, meta description, and description pools hold 300 lines each. Each new line carries 2 to 4 spintax groups. The brand pool and image pool are unchanged. Status. Done.
- AMP description slot. Both AMP templates carry a {{description}} slot as the article opening paragraph. An empty slot is dropped. Status. Done.
- Midas og:image matches twitter:image. The Midas og:image uses the hero image URL. Status. Done.
- Array spin preview. The Array tab previews keyword, spun title, brand, and image per phrase with a Spin ulang button before pages are created. Status. Done.
- Image compression at ZIP generation. JPEG, PNG, and WebP re-encode on canvas at quality 0.8. Animated GIFs re-encode losslessly and keep every frame, delay, and loop count. A result ships only when it is smaller. The six game GIFs do not shrink, so the originals are kept. A toggle in the Generate tab defaults on. Status. Done.
- Folder semantics correction. The slug alone sets the page URL and the ZIP placement, so a page lives at domain.com/slug and at outputs/slug. The folder is a deployment path on the server and only feeds the generated .htaccess, which maps the clean slug URL to the deployed file location with internal rewrite rules placed after the redirect rules. Canonical, sitemap, related links, and asset paths use the slug only. Status. Done.
- Game images load from the CDN. The six game GIFs live on the owner CDN at veldrive.com. Both manifests hold the CDN URLs as amp_game defaults. The twelve local GIF files are deleted from the themes. The image resolver passes absolute URLs through unchanged, so LP, AMP, and BOT render the CDN URLs. The ZIP no longer bundles the GIFs. The Midas ZIP falls from 7.14 MB to 1.60 MB and the Vesper ZIP from 10.25 MB to 4.70 MB. The GIF compression pipeline stays and still applies to any GIF a user adds later. Status. Done.
- Folder aware assetBase and AMP rewrite. The generated assetBase points into the deployment folder, so a foldered page at depth 1 uses ../folder/assets and its AMP at depth 2 uses ../../folder/assets. The folder rewrite rules are prefix rules, so subpaths such as sitemap.xml and the AMP subpath resolve. A custom same-domain AMP URL gets its own rewrite rule into the folder, and the mobile AMP redirect stays before the folder rules so a mobile user on the page URL redirects to the AMP URL and the AMP rule then serves it from the folder. Every page with a folder set gets a rewrite rule. The editor labels the field Folder Deploy. Status. Done.
- Dead buttons and duplicates removed. Panduan, Pengaturan, and Fit buttons are gone. They were visible but never wired. Bersihkan cache is gone. It called the same reload as Muat ulang and cleared no cache. The Desain tab popup toggle is gone. The preview toolbar toggle stays. The TemplateMenu and AppLogo components are deleted. They were never used. Status. Done.
- Editor cleanup tier 2. CSV import and export are gone. The sitemap URL fetch is gone. Sitemap text import stays. The Desain tab read-only info is gone. The theme selector moved from the top bar into the Desain tab. Status. Done.
- Generate Sekarang removed. The button only reloaded the preview and set a timestamp. It saved and downloaded nothing. Muat ulang stays. Status. Done.
- AMP accent colors. Seven preset accent choices per page in the Desain tab. Merah is the default. Vesper and Aurum declare amp_accent. Midas is untouched and its AMP stays hardcoded blue. The shared AMP header gradient, base backgrounds, glows, borders, and nav derive from the accent. Status. Done.
- Aurum banner split. Aurum declares popup_banner_image_url apart from hero_image_url. The hero label is now Gambar banner utama (1920/613). The shared AMP hero uses the popup banner when the theme declares it and falls back to the hero image for Vesper. Status. Done.
- Theme-card picker. The Desain tab theme selector is a 3-column card grid with one card per theme, not a dropdown. Status. Done.
- Non-closable Aurum popup. The Aurum popup X is removed. The footer dismiss button is hidden. Escape and backdrop close are disabled. The editor preview toggle still works through postMessage. Status. Done.
- Live jackpot. The Aurum jackpot number comes from the jp-api.namesvr.dev progressive-jackpot API. A small inline script fetches the plain text number and refreshes it every 4 seconds. A failed fetch keeps the last value. Status. Done.
- Aurum appearance fix. CSS and JS workarounds in template.html force the first provider tab active, animate the winners ticker, and fix the app-download background and visibility. forgot-password.js is repaired and passes node check. home-desktop.js stays byte identical and its carousels, scrolling tabs, and prev/next buttons stay dead. Status. Done.
- Array pages merge defaults. Array and sitemap-import pages merge manifest defaults through mergePageState. Sparse state no longer leaves fields blank. Status. Done.
- Per-page theme. Each page keeps its own theme. The Desain picker changes only the active page. Switching pages syncs the picker, the field lists, and the preview. The ZIP builds each page with its own theme and shares one outputs/assets folder. Status. Done.
- Aurum charset fix. The Aurum template declares UTF-8 as the first element in head. Brand emoji no longer renders as mojibake. Status. Done.
- Markflow docs sync 2026-12-10. PRD, architecture, tasks, and specs match the current code. Status. Done.
- Trailing slash redirects in generated .htaccess. buildHtaccess emits a 301 redirect for each foldered page slug and AMP directory before the deployment rewrite rules. Without it, Apache DirectorySlash redirected a slash-less clean URL to the deployed folder path and exposed the folder in the address bar. Verified live on ideas.or.id/contact-us. Commit ae3e36b. Status. Done.
- Delete last page and delete all. The last page can be deleted. A Hapus semua button in the Halaman card deletes all pages with a two step confirm. At 0 pages the preview shows an empty message, the field panels show an empty card, the Array tab stays available, and exports are blocked with a Belum ada halaman message. A saved empty pages list loads as 0 pages. Commit fbaa00f. Status. Done.
- Markflow docs re-sync 2026-12-10. Trailing slash redirects and delete last page and delete all are now in the docs. PRD, architecture, tasks, and specs match the current code. Status. Done.
