# LPGen Nuxt

[![ci](https://github.com/moritakaaz/lpgen-nuxt/actions/workflows/ci.yml/badge.svg)](https://github.com/moritakaaz/lpgen-nuxt/actions/workflows/ci.yml) [![Built with Markflow](https://img.shields.io/badge/Built_with-Markflow-blue)](https://github.com/moritakaaz/markflow)

LPGen Nuxt is a browser based landing page generator. It turns a downloaded web page into a reusable theme and builds ready to publish HTML and AMP pages. It runs in the browser. No backend server, no PHP, and no XAMPP are needed.

## Stack

- Nuxt 4.7.1 with Nuxt UI 4.13.1
- Tailwind CSS 4.3.5 and Vue 3.5
- Bun 1.4.4 as package manager
- TypeScript

## Quick start

```bash
bun install
bun run dev
```

Open http://localhost:3000.

## Themes

A theme lives in `themes/<slug>`. It holds `template.html`, `amp.html`, `assets`, and `manifest.json`. The manifest declares the theme name, popup, hero slot, and every editable field. The core builds the editor from the manifest, so a new theme needs no core change.

The first theme is Midas. It is the ttfootmassage.com facilities page with a gold hero card and a gacor card popup. Its AMP version is a dark slot landing with six game cards.

## Docs

Project context lives in `markflow`. Start with `markflow/docs/PRD.md` and `markflow/docs/ARCHITECTURE.md`.
