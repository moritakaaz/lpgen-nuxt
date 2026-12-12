# PRD.md

Purpose. This file explains what lpgen-nuxt is for, who uses it, and what it must do.
Read when. You start a new feature or check if a feature still fits the vision.
Do not read when. You need code detail. Open a spec in `specs` instead.

## Vision

LPGen Nuxt is a browser based landing page generator. It turns a downloaded web page into a reusable theme. The owner downloads a page, drops it into a theme folder with a manifest, and edits copy, images, and links in the editor. The generator then builds ready to publish HTML, AMP, and BOT pages. No server is needed. No PHP and no XAMPP are needed.

## Language

- Conversation language. Indonesian and English mix, as the user writes.
- Docs language. English.
- Code language. English.

## Users

- DIAN, solo builder. He downloads templates and generates landing pages from them. He needs to edit brand, copy, images, and links without touching HTML.

## Themes

- Midas. The first theme. It comes from a downloaded slot page with a gold hero card and a gacor card popup. It has its own AMP page and 58 manifest fields.
- Vesper. The second theme. It comes from a RUMAH TOTO SLOT cloaked page with a dark pink and gold popup and a FAQ section. It has no own AMP, so it uses the shared AMP fallback. It has 48 manifest fields. The name is provisional.
- Aurum. The third theme. It comes from a downloaded slotkang.co page with a dark gold design. It has no own AMP, so it uses the shared AMP fallback. It has 52 manifest fields. Its bot page uses a gold accent. The name is provisional.
- Garnet. The fourth theme. It comes from an AGENTOTO88 cloaked page on a Redbubble shell. It has no own AMP, so it uses the shared AMP fallback. It has 56 manifest fields. Its bot page uses a red accent. The name is provisional. The source page had no popup, so one was added from template elements only. DIAN still decides whether to keep, remove, or slow it.
- Shared AMP. One AMP template that serves any theme without its own AMP. It is data driven from the active theme manifest. DIAN redesigned it in a cyber red style. Each page picks one of seven accent colors in the Desain tab, and the header, base, glow, and borders follow that accent. The hero is square and uses the popup banner when the theme declares one, else the hero image.
- Theme names use VS Code style evocative names with personality. They are not letters, game names, or domain names.

## Features

- Manifest themes. A theme folder holds the template, its AMP version, assets, and a manifest.
- Editor from manifest. Tabs and fields are built from the manifest, not from hardcoded code.
- HTML, AMP, and BOT preview. The preview shows the built page and updates as fields change.
- Theme popup. Each theme keeps its own popup. The Midas and Vesper popups are closable and controlled from the toolbar. The Midas popup shows after 12 ms with a 0.03 s fade. The Aurum popup cannot be closed by the visitor. Its X is gone and Escape and backdrop clicks do nothing. The editor preview toggle still hides and shows it. The Garnet source had no popup, so one was added from template elements only with a 12 ms delay. DIAN still decides whether to keep, remove, or slow it.
- Per-page theme. Each page keeps its own theme. The Desain tab picks the theme from a 3-column card grid, not a dropdown. Changing the theme resets only the active page to that theme defaults. Other pages keep their theme and content. Switching pages syncs the picker, the field lists, and the preview to that page theme. The ZIP builds each page with its own theme and shares one outputs/assets folder.
- AMP accent colors. Each page picks one of seven preset accent colors in the Desain tab. Merah is the default. The other choices are Biru Metalic, Ungu Metalic, Emas Metalic, Hijau Zamrud, Perak, and Kuning Metalic. Vesper, Aurum, and Garnet declare the amp_accent field. Midas is untouched and its AMP colors stay hardcoded blue.
- Aurum popup banner. Aurum declares a popup banner field apart from the main banner. The main banner label is Gambar banner utama (1920/613). The shared AMP hero uses the popup banner because it is square, and falls back to the hero image for themes without a popup banner field.
- Live jackpot. The Aurum jackpot number comes from the jp-api.namesvr.dev progressive-jackpot API. A small inline script fetches the plain text number and refreshes it every 4 seconds. The template own jackpot updater never runs because its bundle is corrupt.
- Aurum charset. The Aurum template declares UTF-8 as the first element in head, so emoji in brand names render correctly. Midas, Vesper, and the shared AMP already declared it.
- Add and delete page. Pages are added from manifest defaults and deleted with a two step confirm. The last page can be deleted. A Hapus semua button in the Halaman card deletes all pages with the same two step confirm. With 0 pages, the preview shows an empty message, the field panels show an empty card with a Tambah halaman button, and the Array tab stays available, so Array can start from 0 pages. Exports are blocked with a Belum ada halaman message when no pages exist. A saved empty pages list loads as 0 pages.
- Draft persistence. Edits autosave to localStorage with a backup copy. Reset and restore controls are in the editor.
- Geo blocking and cloaking. Region blocking by country code and a human redirect. Both stay in the product and are never removed.
- Sitemap generator. A global sitemap plus a sitemap per page.
- BOT version. A light semantic page for crawlers. No scripts, no popup, no gtag, no redirect. It reads FAQ fields, so a theme FAQ shows up in the BOT article.
- Array tab. Phrases from array.txt become pages. One page per phrase for the picked theme, or one page per theme when Satu keyword ke semua tema is checked.
- Copy pool and spintax. One pool per theme. Each theme pool holds three .txt files with one variant per line and {a|b|c} spintax. Midas holds midas-title.txt, midas-meta-description.txt, and midas-deskripsi.txt with 220 lines each. Vesper, Aurum, and Garnet hold the same three files with 200 lines each. Line N is one topical set across the three files, so the title, meta description, and description of a page stay matched. The brand pool stays shared and holds 210 lines with its own index. There is no image pool. Images are filled by hand. Pages created from the Array tab take the next variant and spin it once. The spun copy is identical in LP, AMP, and BOT. Pool files live in public/pools and are never committed. The owner installs them by hand from a pool ZIP. The old shared 300 line pools still sit on disk but the code no longer reads them. All four themes declare a description field, so the description pool fills the opening article paragraph. Pool lines can hold a {keyword} placeholder, and it is replaced by the Array phrase before spintax runs.
- Title pool length rule. Every title pool line in every theme spins to at least 13 words. The count uses the shortest option in each spintax group, and {brand} counts as one word. The verify scripts check the rule on every line.
- Keyword rule. Every pool line in every theme holds the exact phrase slot gacor in every possible spin. The rule covers title, meta description, and deskripsi files, because the pages target that keyword. The verify scripts check the phrase on every line.
- H1 from pool title. Array pages set the H1 to the same spun title as the title field. Title and H1 share the title spin group, so one seed gives both the same value. Title and H1 stay editable on their own afterwards.
- Field spintax. Any text or textarea field value with {a|b|c} spins once per page at build time. The spin is seeded by slug and spin group, so LP, AMP, and BOT pick the same option. A field without a spin group uses its own field key as the group. The brand spins with the same seed pattern, so every field on a page uses the same brand. Single brace placeholders like {brand} and the inner braces of {{canonical}} survive the spin untouched. A {keyword} in a field resolves to the slug as words. A generic {{keyword}} token in a template resolves the same way.
- FAQ variation. Vesper FAQ answers vary per page through field spintax typed into the answer fields. Midas FAQ lives in a structured field with one Q and A pair per item, and each pair spins together through a shared spin group. The Midas FAQ exists only in JSON-LD. There is no visible FAQ section in the Midas template. No new pool file exists for FAQs.
- Alt text from keyword and brand. Game image alts read "<game> - <keyword> di <brand>". Hero and popup banner alts carry the brand and the keyword, for example "Banner {{brand}} - {{keyword}}". Alt text stays readable and is not stuffed with keywords.
- AMP description slot. Both AMP templates carry a {{description}} slot as the article opening paragraph, before the meta_description paragraph. An empty slot is dropped instead of shipping an empty paragraph.
- Midas og:image. The Midas og:image uses the hero image URL, so it matches twitter:image and matches Vesper and the shared AMP.
- Array spin preview. Before pages are created, the Array tab shows a preview table with keyword, spun title, brand, and theme per phrase. A Spin ulang button re-rolls the picks without moving the pool index. Creating the pages uses exactly the previewed values. In sequential mode the pool index then advances by the number of created pages. In random mode the sequential indexes do not move.
- Spin groups. One concept spins once. The manifest ThemeField has an optional spinGroup. The spin seed is the slug plus the spin group, or the slug plus the field key when no group is set. Title and H1 share the title group. Meta description shares the longDesc group with the OG, Twitter, and JSON-LD descriptions. FAQ Q and A pairs share one group per pair. The verify script checks that title equals H1 and meta description equals OG description for test slugs.
- Midas copy tokenisation. The Midas manifest grew from 50 to 58 fields. The article paragraphs, the article H2, the info badge, and the FAQ are now fields with the original template text as defaults. The OG, Twitter, and JSON-LD descriptions use the meta_description token. The article tokens are shared by the human page and the AMP page. The visible fifth info row label uses the b_info5_label token. Feature card phrases stay fixed because they do not render. The JSON-LD ratingCount 866e010 stays as-is until DIAN decides.
- Vesper and Aurum copy tokenisation. The Vesper manifest grew from 39 to 48 fields and the Aurum manifest grew from 42 to 52 fields. Hardcoded copy such as article paragraphs, review quotes, and OG descriptions is now tokenised with the original template text as defaults. Each theme also gained its own pool with 200 lines per file.
- Array rebuild. The Array tab is rebuilt around per-theme pools. The Gambar pool row, per-pool upload, Tempel pool, Bawaan reset, the localStorage custom pool layer, the Gunakan pool copy toggle, and the Muat array 10.057 keyword button are gone. The array-10057.txt file stays on disk. The tab keeps paste phrases, Unggah array.txt, the checklist, Buat halaman dari yang dipilih, Preview spin with Spin ulang, sitemap text import, Array from 0 pages, duplicate slugs, and old draft loading. New are the theme picker per batch, the Satu keyword ke semua tema checkbox, the per-theme pool status, the pool index per theme with wrap and warning, and the warning above 50 pages.
- Random pool order. The Array tab has an Urutan pool control with Berurutan and Acak. Berurutan is the default. Acak deals shuffled decks with no repeat inside a batch and reshuffles with a warning when the batch is bigger than the pool. The preview still locks the creation values. The mode persists in the draft.
- Array theme sync. The Array theme picker follows the Desain theme. A watcher copies the active theme into the Array theme on every Desain card pick and page switch. A manual pick in the Array tab is a temporary override for the batch only. It never changes the active page theme.
- Array brand choice. The Array tab has a Brand choice with Dari pool and Brand tertentu. Dari pool is the default and deals brands from the shared brand pool as before. Brand tertentu takes one typed brand, with suggestions from the 210 name pool, and applies it to the whole batch. It also applies in Satu keyword ke semua tema mode. The brand pool index does not advance for a typed brand batch. An empty input falls back to pool dealing. The mode and the typed brand persist in the draft. The preview Judul column shows the real brand instead of the raw {brand} placeholder. The stored title keeps the placeholder.
- Internal links. Each page links to the next pages in a circle (5 by default, adjustable). The Halaman Terkait block is injected before the body close in the human HTML, BOT, and AMP pages. The toggle defaults off and persists in the draft. The block is styled as a dark card with a gold top border in human and BOT pages. The AMP block has no inline style and takes its look from the AMP stylesheet. A {brand} placeholder in a linked page title resolves to that page own brand in the anchor. A leftover {keyword} resolves to the target slug as words.
- Sitemap text import. Pages are created from pasted sitemap text. CSV import and export were removed. The Array tab still takes phrases from array.txt.
- Editor cleanup. The Generate Sekarang button is gone. It only reloaded the preview. The Panduan, Pengaturan, and Fit buttons are gone. They were visible but never wired. The Desain tab popup toggle is gone and the preview toolbar toggle stays. The theme selector moved from the top bar into the Desain tab.
- Full ZIP export. One zip holds outputs per page with HTML, AMP, sitemap, shared assets, a robots.txt, and a generated .htaccess.
- Image compression at ZIP generation. JPEG, PNG, and WebP images re-encode on canvas at quality 0.8 with the same format and dimensions, and EXIF orientation is applied. Animated GIFs decode frame by frame and re-encode losslessly, so every frame keeps its original offset, palette, delay, disposal, transparency, and loop count. A compressed file ships only when it is smaller than the original, so filenames and template references never change. A toggle in the Generate tab turns compression on or off, defaults on, and persists in the draft. The placeholder phone JPEG shrinks from 102,329 bytes to 28,599 bytes. The six game GIFs used to be theme assets and did not shrink, so the originals were kept byte identical. The game GIFs now load from the owner CDN, so they are not stored in the repo and no longer ship in the ZIP. The GIF pipeline still applies to any GIF a user adds later. Single Download HTML, AMP, and BOT buttons are untouched.
- AMP custom path and root level AMP. Each page can set its own AMP folder. A custom AMP URL on the same domain places the AMP file at that path in the ZIP. With a folder set, the AMP file is deployed into the folder and the generated .htaccess rewrites the clean AMP URL to it.
- Custom folder placement. Each page can set a deployment folder, e.g. wp-content/directions. The slug alone sets the page URL, so a page lives at domain.com/slug and at outputs/slug in the ZIP. The folder is the deployment path for everything the page owns, so the page, its AMP, and its assets all live in the folder on the server. The generated assetBase points into the folder, so a foldered page at depth 1 uses ../folder/assets and its AMP at depth 2 uses ../../folder/assets. The generated .htaccess maps the clean slug URL to the deployed file location with internal prefix rewrite rules placed after the redirect rules, so subpaths such as sitemap.xml and the AMP subpath resolve too. It also emits a 301 trailing slash redirect for each page slug and AMP directory before the rewrite rules. Without it, Apache DirectorySlash redirects a slash-less clean URL to the deployed folder path and exposes the folder in the address bar. A custom same-domain AMP URL gets its own rewrite rule into the folder, and the mobile AMP redirect stays before the folder rules so a mobile user on the page URL redirects to the AMP URL and the AMP rule then serves it from the folder. Every page with a folder set gets a rewrite rule. Canonical, sitemap, and related links use the slug only. A bad folder falls back to no folder. The editor labels the field Folder Deploy. A foldered page cannot be previewed locally by opening the file directly. It needs the clean URL through .htaccess, or a flat generate with no Folder Deploy set.
- robots.txt generator. The ZIP holds a robots.txt with a Sitemap line for the domain sitemap. The Generate tab shows the same file with a Copy button and a warning. If the domain already has a robots.txt, the Sitemap line is merged into it instead of overwriting it.
- Toast feedback. Every generate and download action shows a toast at the top right for 8 seconds.
- Google Analytics field. An optional gtag ID field in the SEO tab. An empty value omits the analytics block from the built AMP.
- Light mode only. The app never follows the system dark preference.
- Game images. Six game GIFs load from the owner CDN at veldrive.com and fill the AMP game grid. The manifest amp_game fields hold the CDN URLs as defaults. No game GIF is stored in the repo or bundled in the ZIP.

## Rules the owner set

- Template fidelity. LPGen adapts to the template. The template is never forced to adapt to LPGen. Template structure stays 1 to 1.
- Copywriting comes from the template. The H1, meta description, title, and other copy are surfaced in the editor fields. No invented copywriting fields are added.
- Brands are placeholders. Brand names and login and daftar URLs stay fillable with the owner values.
- Pool brands are the owner brands. The brand pool is used as-is to spread brand keywords.
- MCP first. Every library is used through MCP when one is reachable. APIs and patterns are never guessed from training data.
- Few comments. A comment is written only when logic is hard to follow without it.
- No new branches. DIAN finds the branch workflow a hassle. Work waits for his explicit command before a new branch is made.
- Push to master when done. A finished and verified task is pushed directly to master right away. No asking each time.
- Docs in English. Code in English.

## Out of scope

- Server backend. The app runs fully in the browser.
- PHP and XAMPP. The old PHP generator is replaced, not ported.
- Hosting and deployment. The app builds files. Publishing them is separate.
- SEO pack. The Brief SERP and Cluster tools are undecided and not in scope yet.
- Guide, settings, and Fit buttons. Removed. They were visible but never wired. Status. Done.

## Success

- A new theme works by dropping a folder with template, AMP, assets, and manifest into themes. No core code changes are needed.
- The editor shows only fields that exist in the template. No invented fields appear.
- The built HTML, AMP, and BOT pages have no unresolved tokens and no brand leaks.
- The verify scripts pass. `scripts/verify-images.mjs` passes 50 of 50 checks. `scripts/verify-midas.mjs` passes 120 of 120 checks. `scripts/verify-vesper.mjs` passes 73 of 73 checks. `scripts/verify-aurum.mjs` passes 79 of 79 checks. `scripts/verify-garnet.mjs` passes 81 of 81 checks. `scripts/verify-pools-links.mjs` passes 151 of 151 checks. `scripts/verify-theme-pools.mjs` passes 117 of 117 checks. `scripts/verify-folder-robots.mjs` passes 86 of 86 checks. `scripts/verify-amp-accent.mjs` passes 103 of 103 checks. `scripts/verify-array.mjs` passes 146 of 146 checks. `scripts/verify-spingroup.mjs` passes 57 of 57 checks. `scripts/verify-per-page-theme.mjs` passes 44 of 44 checks. `scripts/verify-amp-url.mjs` passes 32 of 32 checks. `scripts/verify-delete-pages.mjs` passes 33 of 33 checks. Lint, typecheck, and build exit 0.
