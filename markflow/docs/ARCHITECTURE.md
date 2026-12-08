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

- app/pages/index.vue. The editor page with the sidebar, the preview, and the tabs.
- app/app.vue. The app shell. It pins the toast to the top right.
- app/utils/themeLoader.ts. Discovers themes with import.meta.glob on themes/*/manifest.json. It also fetches the shared AMP once and caches it.
- app/utils/buildTheme.ts. Substitutes only manifest declared tokens in the template and AMP. It also builds the shared AMP, places the AMP file, and resolves AMP URLs.
- app/utils/buildBot.ts. Builds the BOT page from the theme bot.html. It discovers info, offers, article, games, reviews, and FAQ sections from the manifest.
- app/utils/geoCloak.ts. Geo blocking, cloaking, and generated .htaccess.
- app/utils/zipExport.ts. Full outputs ZIP export with per page sitemap, shared assets, and robots.txt.
- app/utils/importExport.ts. Array tab plus CSV and sitemap import and export. It also normalises page folders and builds full page paths.
- app/utils/copyPool.ts. Spintax engine, pool loading from /pools/*.txt, and the sequential pool index.
- app/utils/internalLinks.ts. Circular neighbor pick, the Halaman Terkait block, and injection before the body close.
- app/assets/css/main.css. Tailwind and Nuxt UI imports plus the theme font and palette.
- app/components. AppLogo.vue and TemplateMenu.vue.
- themes/midas. Midas theme. It holds template.html, amp.html, bot.html, assets, and manifest.json. It has 50 manifest fields and 222 asset files.
- themes/vesper. Vesper theme. It holds template.html, bot.html, assets, and manifest.json. It has no own AMP. It has 38 manifest fields and 181 asset files.
- themes/shared/amp.html. The shared AMP fallback for themes without their own AMP. It is DIAN's cyber red design, tokenised for any theme.
- public/themes/<slug>. Synced copy of each theme folder. The app fetches template documents from here at runtime.
- scripts/sync-theme-assets.mjs. Copies each theme folder into public/themes/<slug> before dev and build.
- scripts/verify-midas.mjs. Checks the built Midas HTML, AMP, and BOT. It passes 108 of 108 checks.
- scripts/verify-vesper.mjs. Checks the built Vesper HTML, AMP fallback, and BOT. It passes 48 of 48 checks.
- scripts/verify-pools-links.mjs. Checks pool loading, spintax, distinct Array pages, identical LP and AMP copy, the related block, the description field, the {keyword} placeholder, the styled related block, and the related anchor brand fix. It passes 100 of 100 checks.
- scripts/verify-folder-robots.mjs. Checks folder normalisation and guards, nested ZIP placement with depth correct asset paths, foldered canonical and sitemap URLs, .htaccess rules on the full path, root level AMP for a foldered page, robots.txt in the ZIP, and the Folder input plus robots.txt card in the editor. It passes 46 of 46 checks.
- public/pools. Copy pool files and the 10.057 keyword list. Gitignored, never committed.
- Tests. No test folder exists yet. Verification runs through the four verify scripts.

## Flow

1. Pick a theme. The loader reads every manifest under themes.
2. The manifest builds the editor. Tabs and fields come from the manifest.
3. Edit fields. Brand, copy, images, links, and the gtag ID are set in the editor.
4. Drafts autosave. Edits save to localStorage with a backup copy.
5. Build substitutes tokens. Only manifest declared tokens are replaced. Other {{...}} text in the template is left alone.
6. Preview and download. The preview updates as fields change. Generate downloads the built HTML, AMP, or BOT. The ZIP download builds the full outputs folder.
7. Copy pools. Pages created from the Array tab take the next pool variant and spin it once. The spun copy fills only manifest declared fields. A {keyword} placeholder in a pool line is replaced by the Array phrase before spintax runs. Both themes declare a description field, so the description pool fills the opening article paragraph.
8. Internal links. When the toggle is on, the built human, BOT, and AMP pages carry a Halaman Terkait block before the body close. The human and BOT block carries inline styles for a dark card with a gold top border. The AMP block has no inline style and uses the .lpgen-related rules in the AMP stylesheet. Each anchor resolves {brand} in the target title to the target page own brand, and a leftover {keyword} to the target slug as words.
9. AMP fallback. A theme with its own AMP uses it. A theme without one uses the shared AMP, built from the same manifest.
10. BOT build. The BOT page is built from the theme bot.html with sections discovered from the manifest.
11. Folder placement. A page with a folder is placed at outputs/folder/slug in the ZIP. The main page asset base gains one ../ per folder segment. Canonical, sitemap, related links, and .htaccess rules use the full path. A root level AMP URL still places the AMP file at the domain root.
12. robots.txt. The ZIP holds a robots.txt with a Sitemap line for the domain sitemap. The Generate tab shows the same file with a Copy button and a warning to merge the Sitemap line into an existing robots.txt instead of overwriting it.

## Decisions

- Manifest architecture. A new theme needs no core change. This fixes the old problem where every new template forced core edits.
- Nuxt plus Nuxt UI. The editor is a real app with state, forms, and preview. Nuxt gives that with a static build.
- Bun. Installs are much faster than npm or pnpm.
- Light mode only. The owner asked for light mode and no auto dark mode.
- Shared AMP fallback. One data driven AMP serves every theme without its own AMP. A theme AMP still wins when it exists.
- Object fit on amp-img. CSS object fit does not work on amp-img. The AMP runtime only passes object fit and object position from attributes on the tag. Hero and game images carry object fit cover as attributes. Logos carry object fit contain as attributes.
- Game images are local files. The six game GIFs live in the theme assets and are committed to the repo. They are not hotlinked.
- Spintax spins once per page. The spun copy is identical in LP and AMP, like the RANKORA generator.
- Description field in both themes. Midas and Vesper each declare a description field right after meta_description. The opening article paragraph is tokenised to {{description}}. The AMP templates have no description slot, so their article copy stays meta_description.
- {keyword} placeholder. Pool lines can hold {keyword} in the title, meta, and description pools. It is replaced by the Array phrase before spintax runs. An empty phrase drops the placeholder.
- Styled related block. The human and BOT block is a dark card with a gold top border through inline styles. The AMP block has no inline style at all. Its look comes from .lpgen-related rules in the Midas AMP stylesheet in gold and in the shared AMP stylesheet in cyber red.
- Related anchor brand. Each RelatedPage carries the target page brand. renderRelatedBlock resolves {brand} in the anchor title with the exported applyBrand from buildTheme, and a leftover {keyword} with the target slug as words. The resolution runs before escaping, so it covers the preview and the ZIP in human, BOT, and AMP. The active page brand never leaks into an anchor.
- Circular internal links. Each page links to the next pages in a circle, so no page is left unlinked.
- Custom folder placement. normalizeFolder strips leading and trailing slashes, drops dot segments, and falls back to root on bad input. pagePath joins folder and slug. The full path flows through the build as the page slug, so canonical, AMP placement, sitemap, and related links pick it up with no change to the theme builder. The .htaccess page list carries the full path per page.
- robots.txt is merge only. The ZIP writes a minimal robots.txt with one Sitemap line. The editor shows the same file with a Copy button and a warning. It never overwrites a domain robots.txt silently. A domain with its own robots.txt takes the Sitemap line merged in.
- Pools are never committed. Pool files live in public/pools, which is gitignored, because they hold the owner keyword and brand lists.
- SSH push. The GitHub connector returns 403 on writes, so pushes go over SSH with a deploy key.
