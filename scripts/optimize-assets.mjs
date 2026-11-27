/**
 * Asset Optimization & Validation Pipeline:
 * - Optimizes GLBs via @gltf-transform (dedup, prune, weld, EXT_meshopt_compression)
 * - Encodes standalone PBR / Lightmap textures to GPU-compressed KTX2 (BasisU UASTC/ETC1S)
 *   via ktx2-encoder WASM (or toktx if available), keeping WebP as resilient fallback
 * - Audits UV0/UV1, normals, triangle/vertex budgets, and material bindings
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, weld, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';

const MODELS_RAW_DIR = path.resolve('blender_raw/models');
const MODELS_OUT_DIR = path.resolve('public/assets/models');
const TEX_DIR = path.resolve('public/assets/textures');

function hasToktx() {
  try {
    execFileSync('toktx', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function encodeImageToKtx2(srcPngPath, outKtx2Path, { isSRGB = true, uastc = false } = {}) {
  const img = sharp(srcPngPath).ensureAlpha();
  const meta = await img.metadata();
  const w = meta.width || 1024;
  const h = meta.height || 1024;
  // Ensure multiple of 4 for BasisU block compression
  const targetW = Math.max(4, Math.floor(w / 4) * 4);
  const targetH = Math.max(4, Math.floor(h / 4) * 4);
  const pngBuf = await img.resize(targetW, targetH, { fit: 'fill' }).png().toBuffer();

  if (hasToktx()) {
    const tmpPng = `${outKtx2Path}.tmp.png`;
    await fs.writeFile(tmpPng, pngBuf);
    try {
      const args = [
        '--t2',
        '--genmipmap',
        ...(uastc ? ['--encode', 'uastc', '--zcmp', '12'] : ['--encode', 'etc1s', '--qlevel', '192']),
        '--assign_oetf',
        isSRGB ? 'srgb' : 'linear',
        outKtx2Path,
        tmpPng,
      ];
      execFileSync('toktx', args, { stdio: 'pipe' });
      return 'toktx';
    } finally {
      await fs.rm(tmpPng, { force: true });
    }
  }

  const ktx2Bytes = await encodeToKTX2(new Uint8Array(pngBuf), {
    isSRGB,
    isUASTC: uastc,
    generateMipmap: true,
    qualityLevel: uastc ? 200 : 180,
    enableDebug: false,
    imageDecoder: async (buf) => {
      const { data, info } = await sharp(Buffer.from(buf))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return {
        width: info.width,
        height: info.height,
        data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      };
    },
  });
  await fs.writeFile(outKtx2Path, Buffer.from(ktx2Bytes));
  return 'ktx2-encoder-wasm';
}

async function walkFiles(dir, extList) {
  const out = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await walkFiles(full, extList)));
    } else if (extList.some((ext) => e.name.toLowerCase().endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

async function optimizeGlbs() {
  await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
  });

  const glbs = await walkFiles(MODELS_RAW_DIR, ['.glb']);
  if (glbs.length === 0) {
    console.log('No raw GLBs found in', MODELS_RAW_DIR);
    return;
  }

  const report = [];
  for (const rawFile of glbs) {
    const rel = path.relative(MODELS_RAW_DIR, rawFile);
    const outFile = path.join(MODELS_OUT_DIR, rel);
    await fs.mkdir(path.dirname(outFile), { recursive: true });

    const doc = await io.read(rawFile);
    const isCollision = rel.toLowerCase().includes('collision');

    // Audit UV0, UV1, Normals, Triangle Count before optimization
    let primCount = 0;
    let triCount = 0;
    let missingNormals = 0;
    let hasUV0 = false;
    let hasUV1 = false;
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        primCount++;
        const idx = prim.getIndices();
        const pos = prim.getAttribute('POSITION');
        if (idx) triCount += idx.getCount() / 3;
        else if (pos) triCount += pos.getCount() / 3;
        if (!prim.getAttribute('NORMAL')) missingNormals++;
        if (prim.getAttribute('TEXCOORD_0')) hasUV0 = true;
        if (prim.getAttribute('TEXCOORD_1')) hasUV1 = true;
      }
    }

    // Apply clean lossless-topology transforms & Meshopt compression
    // CRITICAL: Exclude PropertyType.MATERIAL from dedup() so PLACEHOLDER Mat_* slot names stay 100% distinct!
    for (const tex of doc.getRoot().listTextures()) {
      tex.dispose();
    }
    await doc.transform(
      dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }),
      prune({ keepLeaves: false, keepSolidTextures: false }),
      ...(isCollision ? [] : [weld({ tolerance: 0.0005 })]),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' })
    );

    doc.createExtension(EXTMeshoptCompression).setRequired(true);

    await io.write(outFile, doc);
    const rawSize = (await fs.stat(rawFile)).size;
    const outSize = (await fs.stat(outFile)).size;
    const embeddedTextures = doc.getRoot().listTextures().length;
    const materialSlots = doc.getRoot().listMaterials().length;

    report.push({
      file: rel.replace(/\\/g, '/'),
      primitives: primCount,
      materials: materialSlots,
      triangles: Math.round(triCount),
      hasUV0,
      hasUV1,
      missingNormals,
      embeddedTextures,
      rawKB: +(rawSize / 1024).toFixed(1),
      outKB: +(outSize / 1024).toFixed(1),
      ratio: `${((1 - outSize / Math.max(rawSize, 1)) * 100).toFixed(1)}%`,
    });
  }

  console.table(report);
  await fs.writeFile(
    path.join(MODELS_OUT_DIR, 'asset_audit.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), assets: report }, null, 2)
  );
}

async function encodeStandaloneTexturesToKtx2(subDir = '') {
  const targetDir = subDir ? path.join(TEX_DIR, subDir) : TEX_DIR;
  const pngs = await walkFiles(targetDir, ['.png', '.jpg', '.jpeg']);
  let ok = 0;
  let fallback = 0;

  for (const file of pngs) {
    // Skip already generated webp/ktx2 intermediates
    if (file.includes('_raw_')) continue;
    const lower = path.basename(file).toLowerCase();
    const isLinear =
      lower.includes('nor') ||
      lower.includes('normal') ||
      lower.includes('orm') ||
      lower.includes('rough') ||
      lower.includes('ao') ||
      lower.includes('disp') ||
      lower.includes('lightmap');
    const uastc = isLinear || lower.includes('shoji') || lower.includes('kanban') || lower.includes('noren');
    const outKtx2 = file.replace(/\.(png|jpe?g)$/i, '.ktx2');

    // Also emit WebP fallback alongside KTX2
    const outWebp = file.replace(/\.(png|jpe?g)$/i, '.webp');
    try {
      await sharp(file).webp({ quality: isLinear ? 92 : 86 }).toFile(outWebp);
    } catch {
      // ignore if already present
    }

    try {
      await encodeImageToKtx2(file, outKtx2, { isSRGB: !isLinear, uastc });
      ok++;
    } catch (err) {
      console.warn(`KTX2 fallback to WebP for ${path.basename(file)}:`, err.message);
      fallback++;
    }
  }
  console.log(`Texture GPU compression complete: ${ok} KTX2 encoded, ${fallback} WebP fallbacks.`);
}

async function main() {
  const mode = process.argv[2] || 'all';
  if (mode === 'all' || mode === 'textures') {
    await encodeStandaloneTexturesToKtx2();
  } else if (mode === 'lightmaps') {
    await encodeStandaloneTexturesToKtx2('lightmaps');
  }
  if (mode === 'all' || mode === 'models' || mode === 'lightmaps') {
    await optimizeGlbs();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
