# PRD.md

Purpose. This file explains what lpgen-nuxt is for, who uses it, and what it must do.
Read when. You start a new feature or check if a feature still fits the vision.
Do not read when. You need code detail. Open a spec in `specs` instead.

## Vision

LPGen Nuxt is a browser based landing page generator. It turns a downloaded web page into a reusable theme. The owner downloads a page, drops it into a theme folder with a manifest, and edits copy, images, and links in the editor. The generator then builds ready to publish HTML and AMP pages. No server is needed. No PHP and no XAMPP are needed.

## Language

- Conversation language. Indonesian and English mix, as the user writes.
- Docs language. English.
- Code language. English.

## Users

- DIAN, solo builder. He downloads templates and generates landing pages from them. He needs to edit brand, copy, images, and links without touching HTML.

## Features

- Manifest themes. A theme folder holds the template, its AMP version, assets, and a manifest.
- Editor from manifest. Tabs and fields are built from the manifest, not from hardcoded code.
- HTML and AMP preview. The preview shows the built page and updates as fields change.
- Gacor card popup. The theme popup is closable and controlled from the toolbar.
- Generate and download. One click builds the page and downloads HTML or AMP.
- Google Analytics field. An optional gtag ID field in the SEO tab.
- Light mode only. The app never follows the system dark preference.

## Out of scope

- Server backend. The app runs fully in the browser.
- PHP and XAMPP. The old PHP generator is replaced, not ported.
- Hosting and deployment. The app builds files. Publishing them is separate.
- SEO pack. The Brief SERP and Cluster tools are undecided and not in scope yet.

## Success

- A new theme works by dropping a folder with template, AMP, assets, and manifest into themes. No core code changes are needed.
- The editor shows only fields that exist in the template. No invented fields appear.
- The built HTML and AMP pages have no unresolved tokens and no brand leaks.
