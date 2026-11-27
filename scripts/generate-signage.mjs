/**
 * Generates crisp, zero-garble traditional Japanese ryokan wooden kanban signboards
 * and indigo/crimson fabric noren curtains via SVG + sharp.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/assets/textures/custom');

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

function verticalCharsSvg(chars, x, startY, stepY, fontSize, fill, stroke = 'none', strokeWidth = 0) {
  return chars
    .map(
      (ch, i) =>
        `<text x="${x}" y="${startY + i * stepY}" text-anchor="middle" font-family="'Yu Mincho', 'MS Mincho', 'Hiragino Mincho ProN', serif" font-weight="700" font-size="${fontSize}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}">${ch}</text>`
    )
    .join('\n');
}

async function generateKanban(filename, chars, subtitle, woodTone = '#2a1a10', goldText = '#e8cf9b') {
  const w = 512;
  const h = 1024;
  // Subtle horizontal wood grain noise lines via deterministic SVG paths
  const grainLines = Array.from({ length: 48 }, (_, i) => {
    const x = Math.round((i / 48) * w);
    const opacity = (0.04 + ((i * 17) % 10) * 0.008).toFixed(3);
    return `<line x1="${x}" y1="0" x2="${x + ((i % 3) - 1) * 4}" y2="${h}" stroke="#0b0603" stroke-opacity="${opacity}" stroke-width="${2 + (i % 4)}"/>`;
  }).join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="${woodTone}"/>
    ${grainLines}
    <rect x="24" y="24" width="${w - 48}" height="${h - 48}" fill="none" stroke="#160c07" stroke-width="10"/>
    <rect x="38" y="38" width="${w - 76}" height="${h - 76}" fill="none" stroke="${goldText}" stroke-opacity="0.35" stroke-width="3"/>
    ${verticalCharsSvg(chars, w / 2, 235, 195, 148, goldText, '#120a05', 3)}
    <text x="${w / 2}" y="${h - 72}" text-anchor="middle" font-family="'Yu Mincho', 'MS Mincho', serif" font-size="34" letter-spacing="8" fill="${goldText}" fill-opacity="0.82">${subtitle}</text>
  </svg>`;

  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT_DIR, filename));
}

async function generateNoren(filename, bgHex, accentHex, centerChar, subLeft, subRight) {
  const w = 1024;
  const h = 512;
  // Subtle woven linen texture
  const weave = [];
  for (let y = 0; y < h; y += 6) {
    weave.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#ffffff" stroke-opacity="0.03" stroke-width="1"/>`);
  }
  for (let x = 0; x < w; x += 6) {
    weave.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="#000000" stroke-opacity="0.06" stroke-width="1"/>`);
  }

  // 4 traditional noren slits
  const slits = [256, 512, 768]
    .map((x) => `<rect x="${x - 4}" y="110" width="8" height="${h - 110}" fill="#05070c" fill-opacity="0.72"/>`)
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect width="${w}" height="${h}" fill="${bgHex}"/>
    ${weave.join('\n')}
    <rect x="0" y="0" width="${w}" height="28" fill="#0d0e14" fill-opacity="0.45"/>
    <circle cx="${w / 2}" cy="268" r="118" fill="none" stroke="${accentHex}" stroke-width="7" stroke-opacity="0.88"/>
    <text x="${w / 2}" y="316" text-anchor="middle" font-family="'Yu Mincho', 'MS Mincho', serif" font-weight="700" font-size="144" fill="${accentHex}">${centerChar}</text>
    ${verticalCharsSvg(subLeft, 128, 170, 68, 48, accentHex)}
    ${verticalCharsSvg(subRight, w - 128, 170, 68, 48, accentHex)}
    ${slits}
  </svg>`;

  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT_DIR, filename));
}

async function main() {
  await ensureDir(OUT_DIR);
  await generateKanban('kanban_notoya.png', ['能', '登', '屋'], '銀山温泉', '#26170e', '#e7cf9e');
  await generateKanban('kanban_shirogane.png', ['白', '銀', '楼'], '大正浪漫', '#1d1410', '#e9d8b4');
  await generateKanban('kanban_yukimiya.png', ['雪', '見', '屋'], '源泉掛流', '#23160f', '#e5cca0');
  await generateNoren('noren_indigo.png', '#1a2740', '#efe4ce', '湯', ['銀', '山', '温', '泉'], ['能', '登', '屋']);
  await generateNoren('noren_crimson.png', '#4a1b1f', '#f0e2c8', '泉', ['白', '銀', '楼'], ['名', '湯']);
  console.log('Generated crisp kanban & noren textures in', OUT_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
