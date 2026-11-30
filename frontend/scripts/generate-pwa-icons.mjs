import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(currentDir, '../public');

function buildStoreIconSvg({ maskable = false } = {}) {
  const scale = maskable ? 0.68 : 0.84;
  const offset = ((1 - scale) * 512) / 2;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#faf6f4" />
  <g transform="translate(${offset}, ${offset}) scale(${scale})">
    <circle cx="256" cy="256" r="228" fill="#fdece4" />
    <circle cx="256" cy="256" r="212" fill="none" stroke="#c98c7c" stroke-width="10" />
    <circle cx="256" cy="256" r="192" fill="#ffffff" stroke="#e8ddd8" stroke-width="4" />

    <!-- Botanical Rose Emblem -->
    <g transform="translate(256, 134)">
      <path d="M0 -34 C16 -34 28 -22 28 -6 C28 12 14 26 0 26 C-14 26 -28 12 -28 -6 C-28 -22 -16 -34 0 -34 Z" fill="#943f4d" />
      <path d="M-36 -6 C-36 -24 -18 -36 -4 -26 C-16 -14 -16 6 -4 18 C-22 18 -36 8 -36 -6 Z" fill="#c98c7c" />
      <path d="M36 -6 C36 -24 18 -36 4 -26 C16 -14 16 6 4 18 C22 18 36 8 36 -6 Z" fill="#c98c7c" />
      <path d="M0 -18 C8 -18 14 -12 14 -4 C14 4 8 10 0 10 C-8 10 -14 4 -14 -4 C-14 -12 -8 -18 0 -18 Z" fill="#fdece4" />
      <circle cx="0" cy="-4" r="6" fill="#943f4d" />
    </g>

    <!-- Crisp Vector "RS" Monogram -->
    <g fill="none" stroke="#943f4d" stroke-width="22" stroke-linecap="round" stroke-linejoin="round">
      <!-- R -->
      <path d="M138 352 V214 H200 C230 214 248 230 248 256 C248 282 230 296 200 296 H138" />
      <path d="M196 296 L248 352" />
      <!-- S -->
      <path d="M366 238 C356 220 336 212 314 212 C284 212 266 228 266 250 C266 274 286 282 318 288 C350 294 370 304 370 328 C370 350 348 364 316 364 C290 364 268 354 258 336" />
    </g>

    <!-- Metallic Rose Gold Accent Rule -->
    <line x1="176" y1="398" x2="336" y2="398" stroke="#c98c7c" stroke-width="8" stroke-linecap="round" />
  </g>
</svg>`;
}

async function generateIcons() {
  await mkdir(publicDir, { recursive: true });

  const standardSvg = buildStoreIconSvg({ maskable: false });
  const maskableSvg = buildStoreIconSvg({ maskable: true });

  const standardBytes = new TextEncoder().encode(standardSvg);
  const maskableBytes = new TextEncoder().encode(maskableSvg);

  await writeFile(path.join(publicDir, 'favicon.svg'), standardSvg, 'utf8');

  await sharp(standardBytes)
    .resize(180, 180)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  await sharp(standardBytes)
    .resize(192, 192)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'pwa-192x192.png'));

  await sharp(standardBytes)
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'pwa-512x512.png'));

  await sharp(maskableBytes)
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'pwa-maskable-512x512.png'));

  console.log('Generated PWA icons in frontend/public/:');
  console.log(' - favicon.svg');
  console.log(' - apple-touch-icon.png (180x180)');
  console.log(' - pwa-192x192.png (192x192)');
  console.log(' - pwa-512x512.png (512x512)');
  console.log(' - pwa-maskable-512x512.png (512x512 maskable)');
}

generateIcons();