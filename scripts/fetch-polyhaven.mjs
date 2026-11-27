/**
 * Fetches genuine CC0 Poly Haven PBR textures & winter night HDRI via official public API,
 * packs AO + Roughness + Metallic into a single Linear ORM map per material,
 * copies local Three.js Basis/Draco/Meshopt decoders into public/decoders/,
 * and updates ASSETS_LICENSES.md with exact provenance & CC0 links.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const PBR_OUT = path.resolve('public/assets/textures/polyhaven');
const HDRI_OUT = path.resolve('public/assets/hdri');
const DECODERS_OUT = path.resolve('public/decoders');

const POLYHAVEN_TEXTURES = [
  { key: 'dark_planks', id: 'dark_wooden_planks', res: '2k', role: '深色古杉木板牆與橋面木板' },
  { key: 'dark_timber', id: 'dark_wood', res: '2k', role: '深褐結構柱樑、窗框與欄杆' },
  { key: 'shikkui_plaster', id: 'white_plaster_02', res: '2k', role: '白漆喰灰泥牆體' },
  { key: 'wet_cobble', id: 'cobblestone_floor_04', res: '2k', role: '融雪濕潤花崗石板步道' },
  { key: 'river_stone', id: 'rustic_stone_wall_02', res: '2k', role: '銀山川石砌護岸與橋墩' },
  { key: 'snow', id: 'snow_02', res: '2k', role: '自然粉雪與屋簷積雪' },
  { key: 'roof_tiles', id: 'grey_roof_tiles_02', res: '2k', role: '傳統深灰瓦片屋頂' },
];

const POLYHAVEN_HDRI = {
  key: 'blue_hour_night',
  id: 'dikhololo_night',
  res: '2k',
  role: '冬夜藍調環境反射 IBL HDRI',
};

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'GinzanOnsenWinter/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function downloadFile(url, destPath) {
  try {
    const st = await fs.stat(destPath);
    if (st.size > 1024) return; // already cached
  } catch {
    // proceed
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'GinzanOnsenWinter/1.0' } });
  if (!res.ok) throw new Error(`Download failed ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, buf);
}

function pickUrl(fileEntry, preferredExts = ['png', 'jpg']) {
  if (!fileEntry) return null;
  for (const ext of preferredExts) {
    if (fileEntry[ext]?.url) return { url: fileEntry[ext].url, ext };
  }
  const first = Object.entries(fileEntry)[0];
  return first ? { url: first[1].url, ext: first[0] } : null;
}

async function packOrm(aoPath, roughPath, outPath, size = 2048) {
  const loadSingleChannel = async (filePath, fallbackVal) => {
    if (!filePath) {
      return Buffer.alloc(size * size, fallbackVal);
    }
    const { data } = await sharp(filePath)
      .resize(size, size, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data;
  };

  const ao = await loadSingleChannel(aoPath, 255);
  const rough = await loadSingleChannel(roughPath, 200);
  const metal = Buffer.alloc(size * size, 0);

  const rgba = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    rgba[i * 3] = ao[i];
    rgba[i * 3 + 1] = rough[i];
    rgba[i * 3 + 2] = metal[i];
  }

  await sharp(rgba, { raw: { width: size, height: size, channels: 3 } })
    .png({ compressionLevel: 9 })
    .toFile(outPath);
}

async function fetchPbrSet(item) {
  console.log(`[PolyHaven] Fetching ${item.id} (${item.res})...`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${item.id}`);
  const dir = path.join(PBR_OUT, item.key);
  await fs.mkdir(dir, { recursive: true });

  const diffPick = pickUrl(files.Diffuse?.[item.res] || files.diff?.[item.res], ['jpg', 'png']);
  const norPick = pickUrl(files.nor_gl?.[item.res] || files.Nor?.[item.res], ['png', 'jpg']);
  const roughPick = pickUrl(files.Rough?.[item.res] || files.rough?.[item.res], ['png', 'jpg']);
  const aoPick = pickUrl(files.AO?.[item.res] || files.ao?.[item.res], ['png', 'jpg']);
  const armPick = pickUrl(files.arm?.[item.res], ['png', 'jpg']);

  if (!diffPick || !norPick) {
    throw new Error(`Missing diffuse/normal maps for ${item.id}`);
  }

  const diffRaw = path.join(dir, `_raw_diff.${diffPick.ext}`);
  const norRaw = path.join(dir, `_raw_nor.${norPick.ext}`);
  await downloadFile(diffPick.url, diffRaw);
  await downloadFile(norPick.url, norRaw);

  // Normalize to clean 2048x2048 PNGs for Blender & KTX2 encoding
  const diffOut = path.join(dir, `${item.key}_albedo.png`);
  const norOut = path.join(dir, `${item.key}_normal.png`);
  const ormOut = path.join(dir, `${item.key}_orm.png`);

  await sharp(diffRaw).resize(2048, 2048, { fit: 'fill' }).png().toFile(diffOut);
  await sharp(norRaw).resize(2048, 2048, { fit: 'fill' }).png().toFile(norOut);

  if (armPick) {
    // Poly Haven 'arm' map is already R=AO, G=Roughness, B=Metallic!
    const armRaw = path.join(dir, `_raw_arm.${armPick.ext}`);
    await downloadFile(armPick.url, armRaw);
    await sharp(armRaw).resize(2048, 2048, { fit: 'fill' }).png().toFile(ormOut);
    await fs.rm(armRaw, { force: true });
  } else {
    let roughRaw = null;
    let aoRaw = null;
    if (roughPick) {
      roughRaw = path.join(dir, `_raw_rough.${roughPick.ext}`);
      await downloadFile(roughPick.url, roughRaw);
    }
    if (aoPick) {
      aoRaw = path.join(dir, `_raw_ao.${aoPick.ext}`);
      await downloadFile(aoPick.url, aoRaw);
    }
    await packOrm(aoRaw, roughRaw, ormOut, 2048);
    if (roughRaw) await fs.rm(roughRaw, { force: true });
    if (aoRaw) await fs.rm(aoRaw, { force: true });
  }

  await fs.rm(diffRaw, { force: true });
  await fs.rm(norRaw, { force: true });

  return {
    ...item,
    url: `https://polyhaven.com/a/${item.id}`,
  };
}

async function fetchHdri(item) {
  console.log(`[PolyHaven] Fetching HDRI ${item.id} (${item.res})...`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${item.id}`);
  const pick = pickUrl(files.hdri?.[item.res], ['hdr', 'exr']);
  if (!pick) throw new Error(`Missing HDRI for ${item.id}`);
  await fs.mkdir(HDRI_OUT, { recursive: true });
  const dest = path.join(HDRI_OUT, `${item.key}.${pick.ext}`);
  await downloadFile(pick.url, dest);
  return {
    ...item,
    ext: pick.ext,
    url: `https://polyhaven.com/a/${item.id}`,
  };
}

async function copyLocalDecoders() {
  const basisSrc = path.resolve('node_modules/three/examples/jsm/libs/basis');
  const dracoSrc = path.resolve('node_modules/three/examples/jsm/libs/draco/gltf');
  const meshoptSrc = path.resolve('node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');

  await fs.mkdir(path.join(DECODERS_OUT, 'basis'), { recursive: true });
  await fs.mkdir(path.join(DECODERS_OUT, 'draco'), { recursive: true });

  for (const f of await fs.readdir(basisSrc)) {
    await fs.copyFile(path.join(basisSrc, f), path.join(DECODERS_OUT, 'basis', f));
  }
  for (const f of await fs.readdir(dracoSrc)) {
    await fs.copyFile(path.join(dracoSrc, f), path.join(DECODERS_OUT, 'draco', f));
  }
  await fs.copyFile(meshoptSrc, path.join(DECODERS_OUT, 'meshopt_decoder.module.js'));
  console.log('Copied offline Basis/Draco/Meshopt decoders to public/decoders/');
}

async function writeLicenseManifest(pbrResults, hdriResult) {
  const rows = [
    ...pbrResults.map(
      (r) => `| ${r.role} | \`${r.id}\` | ${r.res.toUpperCase()} (ORM 合併) | CC0 1.0 | ${r.url} |`
    ),
    `| ${hdriResult.role} | \`${hdriResult.id}\` | ${hdriResult.res.toUpperCase()} ${hdriResult.ext.toUpperCase()} | CC0 1.0 | ${hdriResult.url} |`,
  ].join('\n');

  const md = `# 資產來源與授權清單（Assets & Licenses）

本清單詳實紀錄本專案所有外部 CC0 資產、AI 生成貼圖與原創 Blender 建築之來源與授權。

## 1. Poly Haven PBR 材質與 HDRI（CC0 1.0 Public Domain）

| 用途分類 | Asset ID | 解析度與通道 | 授權 | 來源連結 |
|---|---|---|---|---|
${rows}

## 2. AI 生成補充貼圖與向量排版招牌（專案原創，零烘焙陰影／無假文字）

| 檔案名稱 | 用途 | 製作方式 |
|---|---|---|
| \`custom/shoji_warm_interior.png\` | 大正旅館障子紙暖光窗景（2x2 室內亮度落差變化） | AI 正交平拍無透視生成（無文字） |
| \`custom/taisho_stained_glass.png\` | 大正浪漫彩繪玻璃窗花 | AI 正交平拍無透視生成（無文字） |
| \`custom/kotee_plaster_relief.png\` | 山牆白漆喰鏝繪浮雕 | AI 漫射正交平拍生成（無陰影、無文字） |
| \`custom/kanban_*.png\` | 旅館直書木招牌（能登屋／白銀楼／雪見屋） | Node SVG 向量明朝字體 + 木紋合成（零 AI 假字） |
| \`custom/noren_*.png\` | 傳統和風布質暖簾（藍染「湯」／茜紅「泉」） | Node SVG 向量字體 + 亞麻布紋合成（零 AI 假字） |

## 3. Blender 5.3.0 原創 3D 建築與場景資產

- 所有 GLB 均由 \`blender_scripts/\` 原創腳本建模、烘焙 UV1 Lightmap 並以 \`scripts/optimize-assets.mjs\` 進行 Meshopt 幾何壓縮與 KTX2/BasisU 貼圖壓縮。
`;
  await fs.writeFile(path.resolve('ASSETS_LICENSES.md'), md, 'utf8');
}

async function main() {
  const results = [];
  for (const item of POLYHAVEN_TEXTURES) {
    results.push(await fetchPbrSet(item));
  }
  const hdri = await fetchHdri(POLYHAVEN_HDRI);
  await copyLocalDecoders();
  await writeLicenseManifest(results, hdri);
  console.log('All Poly Haven CC0 assets fetched, ORM-packed, and documented!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
