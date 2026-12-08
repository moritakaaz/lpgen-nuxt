// Downloads the binary theme assets from the GitHub Release and extracts
// them into the project. The binary files (theme images, banner, favicon)
// are not committed to git; they live in the `assets-v1` Release as
// `lpgen-nuxt-assets.zip`.
//
// Usage: bun run setup-assets
// (or: bun scripts/setup-assets.mjs)

import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const RELEASE_TAG = 'assets-v1';
const ASSET_NAME = 'lpgen-nuxt-assets.zip';
const RELEASE_URL = `https://github.com/moritakaaz/lpgen-nuxt/releases/download/${RELEASE_TAG}/${ASSET_NAME}`;

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const zipPath = join(projectRoot, ASSET_NAME);

console.log(`Downloading ${RELEASE_URL} ...`);
const res = await fetch(RELEASE_URL);
if (!res.ok) {
  console.error(`Download failed: HTTP ${res.status} ${res.statusText}`);
  console.error(`Make sure the Release "${RELEASE_TAG}" exists and contains "${ASSET_NAME}".`);
  process.exit(1);
}
writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
console.log(`Saved ${ASSET_NAME} (${(await import('node:fs')).statSync(zipPath).size} bytes).`);

console.log('Extracting ...');
try {
  // Unix/macOS: system unzip.
  execSync(`unzip -o "${zipPath}" -d "${projectRoot}"`, { stdio: 'inherit' });
} catch {
  // Windows: PowerShell Expand-Archive.
  execSync(
    `powershell -Command "Expand-Archive -Force -Path '${zipPath}' -DestinationPath '${projectRoot}'"`,
    { stdio: 'inherit' },
  );
}

console.log('Assets installed. Run `bun run dev` to start the app.');
