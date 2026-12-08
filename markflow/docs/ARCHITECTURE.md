# ARCHITECTURE.md

Purpose. This file explains the stack, the layout, and the flow of lpgen-nuxt.
Read when. You pick a stack or decide where code goes.
Do not read when. You need one feature detail. Open its spec instead.

## Detected stack

- Language. TypeScript. The app code and the theme utils are TypeScript.
- Framework. Nuxt 4.7.1 with Nuxt UI 4.13.1. Styling uses Tailwind CSS 4.3.5. Vue is 3.5.47. Bun 1.4.4 is the package manager.
- Evidence. package.json and nuxt.config.ts.
- Monorepo. No.
- Database. None. State lives in the browser only.

## Layout

- app/pages/index.vue. The editor page with the sidebar, the preview, and the tabs.
- app/utils/themeLoader.ts. Discovers themes with import.meta.glob on themes/*/manifest.json.
- app/utils/buildTheme.ts. Substitutes only manifest declared tokens in the template and AMP.
- app/assets/css/main.css. Tailwind and Nuxt UI imports plus the theme font and palette.
- app/components. AppLogo.vue and TemplateMenu.vue.
- themes/midas. The first theme. It holds template.html, amp.html, assets, and manifest.json.
- public/themes/<slug>. Synced copy of each theme folder. The app fetches template documents from here at runtime.
- scripts/sync-theme-assets.mjs. Copies each theme folder into public/themes/<slug> before dev and build.
- scripts/verify-midas.mjs. Checks the built Midas HTML and AMP for leaks, tokens, and popup behavior.
- Tests. No test folder exists yet. Verification runs through scripts/verify-midas.mjs.

## Flow

1. Pick a theme. The loader reads every manifest under themes.
2. The manifest builds the editor. Tabs and fields come from the manifest.
3. Edit fields. Brand, copy, images, links, and the gtag ID are set in the editor.
4. Build substitutes tokens. Only manifest declared tokens are replaced. Other {{...}} text in the template is left alone.
5. Preview and download. The preview updates as fields change. Generate downloads the built HTML or AMP.

## Decisions

- Manifest architecture. A new theme needs no core change. This fixes the old problem where every new template forced core edits.
- Nuxt plus Nuxt UI. The editor is a real app with state, forms, and preview. Nuxt gives that with a static build.
- Bun. Installs are much faster than npm or pnpm.
- Light mode only. The owner asked for light mode and no auto dark mode.
