# ARCHITECTURE.md

Purpose. This file explains the stack, the layout, and the flow of lpgen-nuxt.
Read when. You pick a stack or decide where code goes.
Do not read when. You need one feature detail. Open its spec instead.

## Detected stack

- Language. TypeScript. The app code and the theme utils are TypeScript.
- Framework. Nuxt 4.7.1 with Nuxt UI 4.13.1. Styling uses Tailwind CSS 4.3.5. Vue is 3.5. Bun 1.4.4 is the package manager. ZIP export uses JSZip 3.10.2.
- Evidence. package.json and nuxt.config.ts.
- Monorepo. No.
- Database. None. State lives in the browser only. Drafts live in localStorage.
- Repo. The code lives in `moritakaaz/lpgen-nuxt` on the master branch. Pushes go over SSH with a deploy key. The GitHub connector cannot write to this repo.
- CI. GitHub Actions runs on push with Bun 1.4.4. It runs install, lint, and typecheck.

## Layout

- app/pages/index.vue. The editor page with the sidebar, the preview, and the tabs. It shows the Array spin preview table and creates Array pages from the previewed rows. It sets the H1 to the previewed title when the manifest declares an H1 field.
- app/app.vue. The app shell. It pins the toast to the top right.
- app/utils/themeLoader.ts. Discovers themes with import.meta.glob on themes/*/manifest.json. It also fetches the shared AMP once and caches it.
- app/utils/buildTheme.ts. Substitutes only manifest declared tokens in the template and AMP. It also builds the shared AMP, places the AMP file, and resolves AMP URLs. It spins text and textarea fields with a seeded spin, substitutes the generic {{keyword}} token, drops an empty AMP description paragraph, and builds the shared AMP game grid with keyword and brand alts.
- app/utils/buildBot.ts. Builds the BOT page from the theme bot.html. It discovers info, offers, article, games, reviews, and FAQ sections from the manifest. It applies the same seeded spin as buildTheme, so BOT copy matches LP and AMP. Its game alts use the same keyword and brand format.
- app/utils/geoCloak.ts. Geo blocking, cloaking, and generated .htaccess.
- app/utils/zipExport.ts. Full outputs ZIP export with per page sitemap, shared assets, and robots.txt. It takes an optional compressImages flag, default true, and reports saved bytes.
- app/utils/imageCompress.ts. Compresses images at ZIP time. JPEG, PNG, and WebP re-encode on canvas at quality 0.8. Animated GIFs decode with gifuct-js and re-encode with omggif, keeping every frame, delay, and loop count. A result ships only when it is smaller than the original.
- app/utils/importExport.ts. Array tab plus CSV and sitemap import and export. It also normalises page deployment folders.
- app/utils/copyPool.ts. Spintax engine, pool loading from /pools/*.txt, and the sequential pool index. It also builds the Array spin preview rows.
- app/utils/internalLinks.ts. Circular neighbor pick, the Halaman Terkait block, and injection before the body close. Its anchor labels spin a target title with the target page seed, so the anchor matches the target page title.
- app/assets/css/main.css. Tailwind and Nuxt UI imports plus the theme font and palette.
- app/components. AppLogo.vue and TemplateMenu.vue.
- themes/midas. Midas theme. It holds template.html, amp.html, bot.html, assets, and manifest.json. It has 50 manifest fields and 222 asset files.
- themes/vesper. Vesper theme. It holds template.html, bot.html, assets, and manifest.json. It has no own AMP. It has 38 manifest fields and 181 asset files.
- themes/shared/amp.html. The shared AMP fallback for themes without their own AMP. It is DIAN's cyber red design, tokenised for any theme.
- public/themes/<slug>. Synced copy of each theme folder. The app fetches template documents from here at runtime.
- scripts/sync-theme-assets.mjs. Copies each theme folder into public/themes/<slug> before dev and build.
- scripts/verify-midas.mjs. Checks the built Midas HTML, AMP, and BOT. It passes 120 of 120 checks.
- scripts/verify-vesper.mjs. Checks the built Vesper HTML, AMP fallback, and BOT. It passes 62 of 62 checks.
- scripts/verify-pools-links.mjs. Checks pool loading, spintax, distinct Array pages, identical LP and AMP copy, the related block, the description field, the {keyword} placeholder, the styled related block, and the related anchor brand fix. It also checks the H1 from pool title, field spintax, FAQ variation, alt text, the 300 line pools, the AMP description slot, the og:image match, and the Array spin preview. It passes 151 of 151 checks.
- scripts/verify-folder-robots.mjs. Checks folder normalisation and guards, slug-only ZIP placement, slug-only canonical and sitemap URLs, the folder-aware assetBase that points into the deployment folder, prefix .htaccess rewrite rules that cover subpaths, a rewrite rule for a custom same-domain AMP URL into the folder, a rewrite rule for every page with a folder set, robots.txt in the ZIP, and the Folder Deploy input plus robots.txt card in the editor. It passes 74 of 74 checks.
- scripts/verify-images.mjs. Checks image compression at ZIP generation. It passes 50 of 50 checks.
- scripts/shot-array-preview.mjs. Renders the Array spin preview table from the real helper and real pools and writes shot-array-preview.png.
- public/pools. Copy pool files and the 10.057 keyword list. Gitignored, never committed. The title, meta, and description pools hold 300 lines each. The brand pool holds 210 lines.
- Tests. No test folder exists yet. Verification runs through the five verify scripts.

## Flow

1. Pick a theme. The loader reads every manifest under themes.
2. The manifest builds the editor. Tabs and fields come from the manifest.
3. Edit fields. Brand, copy, images, links, and the gtag ID are set in the editor.
4. Drafts autosave. Edits save to localStorage with a backup copy.
5. Build substitutes tokens. Only manifest declared tokens are replaced. Other {{...}} text in the template is left alone.
6. Preview and download. The preview updates as fields change. Generate downloads the built HTML, AMP, or BOT. The ZIP download builds the full outputs folder.
7. Copy pools and field spintax. Pages created from the Array tab take the next pool variant and spin it once. The spun copy fills only manifest declared fields. A {keyword} placeholder in a pool line is replaced by the Array phrase before spintax runs. Both themes declare a description field, so the description pool fills the opening article paragraph. Any text or textarea field with {a|b|c} spins once per page at build time, seeded by slug and field key, so LP, AMP, and BOT agree. The H1 takes the same spun title as the title field on Array pages with pools on. Before pages are created, the Array tab previews one row per phrase with keyword, spun title, brand, and image. A re-spin re-rolls the picks without moving the pool index. The pool index advances only when pages are created with pools on.
8. Internal links. When the toggle is on, the built human, BOT, and AMP pages carry a Halaman Terkait block before the body close. The human and BOT block carries inline styles for a dark card with a gold top border. The AMP block has no inline style and uses the .lpgen-related rules in the AMP stylesheet. Each anchor resolves {brand} in the target title to the target page own brand, and a leftover {keyword} to the target slug as words.
9. AMP fallback. A theme with its own AMP uses it. A theme without one uses the shared AMP, built from the same manifest. Both AMP templates carry a {{description}} slot as the article opening paragraph, before the meta_description paragraph. An empty slot is dropped. Game image alts read "<game> - <keyword> di <brand>".
10. BOT build. The BOT page is built from the theme bot.html with sections discovered from the manifest.
11. Folder placement. The slug alone sets the page URL and the ZIP placement, so a page lives at outputs/slug. The folder is the deployment path for everything the page owns, so the page, its AMP, and its assets all live in the folder on the server. The generated assetBase points into the folder, so a foldered page at depth 1 uses ../folder/assets and its AMP at depth 2 uses ../../folder/assets. The generated .htaccess maps the clean slug URL to the deployed file location with internal prefix rewrite rules placed after the redirect rules. A custom same-domain AMP URL gets its own rewrite rule into the folder. Canonical, sitemap, and related links use the slug only.
12. robots.txt. The ZIP holds a robots.txt with a Sitemap line for the domain sitemap. The Generate tab shows the same file with a Copy button and a warning to merge the Sitemap line into an existing robots.txt instead of overwriting it.

## Decisions

- Manifest architecture. A new theme needs no core change. This fixes the old problem where every new template forced core edits.
- Nuxt plus Nuxt UI. The editor is a real app with state, forms, and preview. Nuxt gives that with a static build.
- Bun. Installs are much faster than npm or pnpm.
- Light mode only. The owner asked for light mode and no auto dark mode.
- Shared AMP fallback. One data driven AMP serves every theme without its own AMP. A theme AMP still wins when it exists.
- Object fit on amp-img. CSS object fit does not work on amp-img. The AMP runtime only passes object fit and object position from attributes on the tag. Hero and game images carry object fit cover as attributes. Logos carry object fit contain as attributes.
- Game images load from the CDN. The six game GIFs live on the owner CDN at veldrive.com. The manifest amp_game fields hold the CDN URLs as defaults. The image resolver passes absolute URLs through unchanged, so LP, AMP, and BOT all render the CDN URLs. No game GIF is stored in the repo or bundled in the ZIP.
- Spintax spins once per page. The spun copy is identical in LP and AMP, like the RANKORA generator.
- Description field in both themes. Midas and Vesper each declare a description field right after meta_description. The opening article paragraph is tokenised to {{description}}. Both AMP templates now carry the same {{description}} slot as the article opening paragraph, before the meta_description paragraph. An empty slot is dropped.
- {keyword} placeholder. Pool lines can hold {keyword} in the title, meta, and description pools. It is replaced by the Array phrase before spintax runs. An empty phrase drops the placeholder.
- Seeded field spintax. A text or textarea field with {a|b|c} spins at build time with a seed built from the slug and the field key. The same seed runs in buildTheme and buildBot, so LP, AMP, and BOT pick the same option. The brand spins with a seed built from the slug and the word brand, so every field on a page uses the same brand. Only groups with a pipe spin. Single brace placeholders like {brand} and the inner braces of {{canonical}} survive untouched.
- Generic {{keyword}} token. buildTheme substitutes {{keyword}} in any template with the slug as words, using the last path segment. A {keyword} in a field value resolves the same way through the spin.
- AMP description slot is dropped when empty. An AMP description paragraph with no description value, or a theme with no description field, is removed from the built AMP instead of shipping an empty paragraph or an unresolved token.
- Midas og:image matches twitter:image. The Midas og:image uses {{hero_image_url}} instead of a gallery image, so social previews match the Twitter card and match Vesper and the shared AMP.
- Array spin preview. previewArrayPages builds one row per selected phrase from the pool index onward. The rows are stored, so creating pages uses exactly the previewed values. A re-spin re-rolls the random picks without moving the pool index. The pool index advances by the number of created pages only when pages are created with pools on. Without pools, a row keeps the phrase as its title and the current brand.
- H1 follows the pool title. Title and H1 hold identical copy in both themes, so one spun value fills both on Array pages with pools on. Both stay editable on their own afterwards.
- Alt text from keyword and brand. Game alts read "<game> - <keyword> di <brand>". Hero and popup banner alts carry the brand and the keyword. The text stays readable and is not stuffed with keywords.
- FAQ variation needs no new pool. Vesper FAQ answers vary per page through field spintax typed into the answer fields.
- Pools hold 300 lines. The title, meta description, and description pools grew from 210 to 300 lines. Each new line carries 2 to 4 spintax groups, and 30 of the 90 new lines in each file carry a {keyword} placeholder. The brand pool stays at 210 lines and the image pool at 10 URLs.
- Styled related block. The human and BOT block is a dark card with a gold top border through inline styles. The AMP block has no inline style at all. Its look comes from .lpgen-related rules in the Midas AMP stylesheet in gold and in the shared AMP stylesheet in cyber red.
- Related anchor brand. Each RelatedPage carries the target page brand. renderRelatedBlock resolves {brand} in the anchor title with the exported applyBrand from buildTheme, and a leftover {keyword} with the target slug as words. The resolution runs before escaping, so it covers the preview and the ZIP in human, BOT, and AMP. The active page brand never leaks into an anchor.
- Circular internal links. Each page links to the next pages in a circle, so no page is left unlinked.
- Custom folder placement. normalizeFolder strips leading and trailing slashes, drops dot segments, and falls back to no folder on bad input. The slug alone flows through the build as the page slug, so canonical, sitemap, and related links use the slug only. The assetBase climbs out of the clean URL depth and then into the folder, so a foldered page points its assets at the deployed folder. The .htaccess page list carries the slug, the folder, and the AMP directory, and buildHtaccess appends internal prefix rewrite rules that map each clean slug URL and each custom same-domain AMP URL to its deployed file location after the geo, mobile AMP, and cloaking redirect rules. The mobile AMP redirect stays before the folder rules. Every page with a folder set gets a rewrite rule. The editor labels the field Folder Deploy.
- robots.txt is merge only. The ZIP writes a minimal robots.txt with one Sitemap line. The editor shows the same file with a Copy button and a warning. It never overwrites a domain robots.txt silently. A domain with its own robots.txt takes the Sitemap line merged in.
- Pools are never committed. Pool files live in public/pools, which is gitignored, because they hold the owner keyword and brand lists.
- Image compression at ZIP generation. Compression runs in the browser at ZIP time, not in the preview. JPEG, PNG, and WebP re-encode on canvas at quality 0.8 with the same format and dimensions, and EXIF orientation is applied. Animated WebP and APNG are skipped, because canvas only sees the first frame. Animated GIFs decode with gifuct-js, keep every frame at its original offset with its original palette, delays, disposal, transparency, and Netscape loop count, then re-encode with omggif LZW, so the result is pixel perfect by construction. A result ships only when it is smaller than the original, so filenames and template references never change. The six game GIFs used to be theme assets and did not shrink. Their re-encodes came out 0.1 to 2.6 percent larger, so the originals were kept. The game GIFs now load from the owner CDN, so the pipeline no longer processes them at ZIP time. It still applies to any GIF a user adds later. The Generate tab toggle lets the owner turn compression off. ZIP level stays 6. No gzip rules, no HTML minification, and no dead asset cleanup were added.
- SSH push. The GitHub connector returns 403 on writes, so pushes go over SSH with a deploy key.
