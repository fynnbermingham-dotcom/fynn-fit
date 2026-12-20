/**
 * Draws the app icons from one SVG source (the same mark as src/ui/Logo.tsx).
 * Run with `npm run icons` after changing the design; the PNGs are committed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'public');

/** @param {{ rounded: boolean }} options */
function logoSvg({ rounded }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7d5ff0"/>
      <stop offset="1" stop-color="#5a3dd0"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="url(#bg)"/>
  <g fill="none" stroke-width="50" transform="rotate(-90 256 256)">
    <circle cx="256" cy="256" r="146" stroke="#ffffff" stroke-dasharray="300 618" stroke-dashoffset="0"/>
    <circle cx="256" cy="256" r="146" stroke="#ffffff" stroke-opacity="0.72" stroke-dasharray="250 668" stroke-dashoffset="-318"/>
    <circle cx="256" cy="256" r="146" stroke="#ffffff" stroke-opacity="0.46" stroke-dasharray="314 604" stroke-dashoffset="-586"/>
  </g>
  <path d="M256 316c-34-14-52-44-50-80 2-30 22-56 50-72 28 16 48 42 50 72 2 36-16 66-50 80z" fill="#ffffff"/>
  <path d="M256 186v118" stroke="#6a4ce2" stroke-width="9" stroke-linecap="round"/>
</svg>
`;
}

async function png(svg, size, file) {
  const target = resolve(publicDir, file);
  await mkdir(dirname(target), { recursive: true });
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(target);
  console.log(`wrote ${file}`);
}

const rounded = logoSvg({ rounded: true });
const square = logoSvg({ rounded: false });

await writeFile(resolve(publicDir, 'favicon.svg'), rounded);
console.log('wrote favicon.svg');
// Regular icons keep their own rounded corners.
await png(rounded, 192, 'icons/icon-192.png');
await png(rounded, 512, 'icons/icon-512.png');
// Maskable and Apple icons must fill the square: the system cuts the shape.
await png(square, 512, 'icons/icon-maskable-512.png');
await png(square, 180, 'icons/apple-touch-icon.png');
