/**
 * App-icon variant generator (2026-11-17).
 *
 * The shipped icon artwork (icons/icon-source.png, 1024×1024 transparent,
 * red stage + three white robots keyed out of the original black-background
 * render — engineering-log/2026.9.7 续三) stays untouched as the LIGHT
 * variant. This script derives, without touching a single subject pixel:
 *
 *  - AppIcon.icon/Assets/icon-day.png   — byte copy of icon-source.png
 *  - AppIcon.icon/Assets/icon-night.png — same art at the same position on a
 *    full-bleed pure #000000 canvas (dark variant; subject does not move
 *    between appearances)
 *  - dock/icon-day.png / dock/icon-night.png — full-tile rounded artwork for
 *    the runtime Dock override (setApplicationIconImage draws the image as
 *    the whole tile): white / pure-black rounded tile with the subject
 *    centered, so "light" pinned at runtime looks exactly like today's
 *    light-mode Dock tile and "dark" is the pure-black version.
 *
 * Rendering goes through headless Chrome (playwright-core, system channel)
 * so the compositing matches what the artwork pipeline used. No new deps.
 *
 * Usage: node scripts/make-icon-variants.mjs   (from the repo root)
 */
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(ROOT, 'apps', 'console', 'src-tauri', 'icons');
const SRC = join(ICONS, 'icon-source.png');
const S = 1024;
const TILE_INSET = 100; // tile 824 on 1024 — same proportions as the shipped art frame
const TILE_RX = 200;

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const page = await browser.newPage();

const srcB64 = readFileSync(SRC).toString('base64');
const out = await page.evaluate(
  async ({ b64, S, inset, rx }) => {
    const load = (b64) =>
      new Promise((res, rej) => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => rej(new Error('decode failed'));
        img.src = 'data:image/png;base64,' + b64;
      });
    const art = await load(b64);

    const trimBounds = (img) => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++)
          if (d[(y * c.width + x) * 4 + 3] > 8) {
            if (x < x0) x0 = x;
            if (y < y0) y0 = y;
            if (x > x1) x1 = x;
            if (y > y1) y1 = y;
          }
      return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    };
    const bounds = trimBounds(art);

    // Night full-bleed: identical geometry to the source (subject does not
    // shift between appearances), background pure black across the canvas.
    const night = document.createElement('canvas');
    night.width = S;
    night.height = S;
    const ng = night.getContext('2d');
    ng.fillStyle = '#000000';
    ng.fillRect(0, 0, S, S);
    ng.drawImage(art, 0, 0);

    // Runtime Dock tiles: rounded full-tile artwork, subject centered with a
    // fixed margin so both variants share one layout.
    const tile = (fill) => {
      const c = document.createElement('canvas');
      c.width = S;
      c.height = S;
      const g = c.getContext('2d');
      g.beginPath();
      const r = rx, x = inset, y = inset, w = S - inset * 2, h = w;
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      const box = w * 0.82;
      const scale = Math.min(box / bounds.w, box / bounds.h);
      const dw = bounds.w * scale, dh = bounds.h * scale;
      g.drawImage(
        art,
        bounds.x0, bounds.y0, bounds.w, bounds.h,
        x + (w - dw) / 2, y + (h - dh) / 2, dw, dh,
      );
      return c;
    };

    const toPng = (c) => c.toDataURL('image/png').split(',')[1];
    return {
      night: toPng(night),
      dayTile: toPng(tile('#FFFFFF')),
      nightTile: toPng(tile('#000000')),
      artBounds: bounds,
    };
  },
  { b64: srcB64, S, inset: TILE_INSET, rx: TILE_RX },
);

await browser.close();

const assetDir = join(ICONS, 'AppIcon.icon', 'Assets');
const dockDir = join(ICONS, 'dock');
mkdirSync(assetDir, { recursive: true });
mkdirSync(dockDir, { recursive: true });
writeFileSync(join(assetDir, 'icon-day.png'), readFileSync(SRC)); // light = current art, untouched
writeFileSync(join(assetDir, 'icon-night.png'), Buffer.from(out.night, 'base64'));
writeFileSync(join(dockDir, 'icon-day.png'), Buffer.from(out.dayTile, 'base64'));
writeFileSync(join(dockDir, 'icon-night.png'), Buffer.from(out.nightTile, 'base64'));
console.log(
  `variants written: subject bounds ${out.artBounds.w}x${out.artBounds.h}` +
    ` (light copy + night full-bleed #000 + 2 dock tiles)`,
);
