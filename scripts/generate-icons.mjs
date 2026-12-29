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
  <clipPath id="c"><rect width="512" height="512" ${rounded ? 'rx="112"' : ''}/></clipPath>
  <g clip-path="url(#c)">
  <rect width="512" height="512" fill="#8a2f1a"/>
  <path d="M0 128H512" stroke="#5e1f10" stroke-width="7"/><path d="M0 256H512" stroke="#5e1f10" stroke-width="7"/><path d="M0 384H512" stroke="#5e1f10" stroke-width="7"/>
  </g>
  <g transform="translate(256 262) rotate(38)">
    <rect x="-15" y="-60" width="30" height="262" rx="8" fill="#e9c792" />
    <path d="M-54-190Q-54-212-32-212H40Q60-212 60-192V-70Q60-44 30-40L14-12H-14L-26-40Q-54-46-54-74Z" fill="#f4b81f" />
    <path d="M-54-92L60-178V-112L-36-42Q-54-50-54-74Z" fill="#173f63" />
  </g>
  <g transform="translate(256 262) rotate(-38) scale(-1 1)">
    <rect x="-15" y="-60" width="30" height="262" rx="8" fill="#e9c792" />
    <path d="M-54-190Q-54-212-32-212H40Q60-212 60-192V-70Q60-44 30-40L14-12H-14L-26-40Q-54-46-54-74Z" fill="#fff3d8" />
    <path d="M-54-158H60V-100H-54Z" fill="#d9381f" />
  </g>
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
