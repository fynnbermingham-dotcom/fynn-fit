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
  <rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="#d9381f"/>
  <path d="M51 263Q51 323 72 393Q118 543 211 610Q304 676 410 676Q467 676 511 659Q555 642 592 610L619 631Q646 652 664 660Q683 668 706 668Q731 668 746 657Q761 646 761 625Q761 614 757 603L701 447Q692 420 680 409Q667 398 642 398Q616 398 600 416Q583 435 562 480Q538 527 523 542Q508 557 479 557Q438 557 400 506Q362 456 331 355Q305 270 305 213Q305 163 324 138Q343 114 375 114Q422 114 452 135Q483 156 515 192Q535 214 548 224Q560 235 574 235Q592 235 612 217Q632 199 631 181Q632 159 596 113Q559 67 494 30Q430 -6 348 -6Q264 -6 197 25Q130 56 90 116Q51 177 51 263Z" fill="#fff3d8" transform="translate(45 431) scale(0.52 -0.52)"/>
  <g fill="#d9381f"><circle cx="428" cy="112" r="42"/><circle cx="384" cy="150" r="30"/><circle cx="430" cy="178" r="30"/></g>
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
