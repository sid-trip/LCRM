import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SRC_DIR = path.join(__dirname, 'src');
const DIST_DIR = path.join(__dirname, 'dist');

async function build() {
  console.log('⚡ Building LeetRecall Pixel Art Extension...');

  // Ensure dist directories exist
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'background'), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'content'), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'injected'), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'popup'), { recursive: true });
  fs.mkdirSync(path.join(DIST_DIR, 'icons'), { recursive: true });

  // 1. Copy Manifest
  fs.copyFileSync(
    path.join(SRC_DIR, 'manifest.json'),
    path.join(DIST_DIR, 'manifest.json')
  );

  // 2. Copy static files & CSS
  fs.copyFileSync(
    path.join(SRC_DIR, 'content/content.css'),
    path.join(DIST_DIR, 'content/content.css')
  );
  fs.copyFileSync(
    path.join(SRC_DIR, 'injected/interceptor.js'),
    path.join(DIST_DIR, 'injected/interceptor.js')
  );
  fs.copyFileSync(
    path.join(SRC_DIR, 'popup/popup.html'),
    path.join(DIST_DIR, 'popup/popup.html')
  );
  fs.copyFileSync(
    path.join(SRC_DIR, 'popup/popup.css'),
    path.join(DIST_DIR, 'popup/popup.css')
  );

  // 3. Copy icons
  const iconFiles = fs.readdirSync(path.join(SRC_DIR, 'icons'));
  for (const f of iconFiles) {
    fs.copyFileSync(
      path.join(SRC_DIR, 'icons', f),
      path.join(DIST_DIR, 'icons', f)
    );
  }

  // 4. Bundle scripts using esbuild
  // background.js
  await esbuild.build({
    entryPoints: [path.join(SRC_DIR, 'background/background.js')],
    bundle: true,
    outfile: path.join(DIST_DIR, 'background/background.js'),
    format: 'iife',
    target: 'chrome110'
  });

  // content.js
  await esbuild.build({
    entryPoints: [path.join(SRC_DIR, 'content/content.js')],
    bundle: true,
    outfile: path.join(DIST_DIR, 'content/content.js'),
    format: 'iife',
    target: 'chrome110'
  });

  // popup.js
  await esbuild.build({
    entryPoints: [path.join(SRC_DIR, 'popup/popup.js')],
    bundle: true,
    outfile: path.join(DIST_DIR, 'popup/popup.js'),
    format: 'iife',
    target: 'chrome110'
  });

  console.log('✅ Build completed successfully! Output ready in ./dist');
}

build().catch((err) => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});
