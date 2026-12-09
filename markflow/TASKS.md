# TASKS.md

Purpose. This file tracks active work for lpgen-nuxt.
Read when. You start work or you want to know what is done and what is left.
Do not read when. You only need one spec. Open that spec directly instead.

## Active

- Image upload. Fields take URLs only. No file upload yet. Status. TBD.
- Vesper theme name. Vesper is a provisional name. DIAN confirms it or picks a new one. Status. TBD.
- Midas AMP logo size. The logo uses object fit contain in a 180 by 46 box, so it renders small with empty side space. Making it bigger needs a box or logo change. Status. TBD.
- SEO pack. The Brief SERP and Cluster tools are undecided. Status. TBD.
- CI green. CI runs on push, but no green run is confirmed yet. Status. TBD.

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
- Add and delete page. Pages are added from manifest defaults and deleted with a two step confirm. Status. Done.
- Draft persistence. Edits autosave to localStorage with a backup copy. Status. Done.
- Geo blocking and cloaking. Region blocking by country code and a human redirect. Status. Done.
- Sitemap generator. A global sitemap plus a sitemap per page. Status. Done.
- BOT version. A light semantic page for crawlers. It reads FAQ fields. Status. Done.
- Array tab. Phrases from array.txt become pages. Status. Done.
- CSV and sitemap import and export. Pages move in and out as CSV or sitemap text. Status. Done.
- Full ZIP export. One zip holds outputs per page with HTML, AMP, sitemap, shared assets, and a generated .htaccess. Status. Done.
- AMP custom path and root level AMP. Each page can set its own AMP folder. A same domain custom AMP URL places the AMP file at that path. Status. Done.
- Toast feedback. Generate and download actions show a toast at the top right for 8 seconds. Status. Done.
- AMP game images and logo placeholder. Six game GIFs ship as theme assets. The AMP logo uses a placeholder token. Status. Done.
- Object fit attributes on amp-img. Hero and game images use object fit cover attributes. Logos use object fit contain attributes. Status. Done.
- Hero phone placeholder. Both themes default the hero to the phone placeholder image. Status. Done.
- Font Awesome nav icons on shared AMP. The bottom nav uses the same Font Awesome icons as Midas. Status. Done.
- Vesper game list and shine hover. Vesper shows the six game GIFs. Game cards have a lift, glow, and shine sweep on hover. Status. Done.
- Reset draft, reset settings, and restore backup. The controls work from the draft keys. Status. Done.
- Markflow docs sync. PRD, architecture, tasks, and specs match the current code. Status. Done.
- Copy pool and spintax. Five pools with {a|b|c} spintax. Array pages take the next variant and spin it once. Spun copy is identical in LP and AMP. Status. Done.
- Internal links. Halaman Terkait block with 5 circular links per page, injected before the body close in HTML, BOT, and AMP. Toggle defaults off. Status. Done.
- Description pool field. Both themes declare a description field after meta_description, and the opening article paragraph is tokenised to {{description}}. Array pages fill it from the description pool, spun once. Status. Done.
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
