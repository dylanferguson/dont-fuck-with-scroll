#!/usr/bin/env bun
/**
 * Multi-browser build script for Don't Fuck With Scroll (Bun, zero dependencies).
 * Generates crisp RGBA PNG icons and builds:
 *   - dist/chrome  (+ dist/dont-fuck-with-scroll-chrome.zip)
 *   - dist/firefox (+ dist/dont-fuck-with-scroll-firefox.zip)
 *   - dist/safari  (+ dist/dont-fuck-with-scroll-safari.zip)
 */

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { deflateRawSync, deflateSync } from 'node:zlib';

const ROOT = resolve(import.meta.dir, '..');
const SRC_DIR = join(ROOT, 'src');
const MANIFESTS_DIR = join(ROOT, 'manifests');
const DIST_DIR = join(ROOT, 'dist');
const ICONS_DIR = join(SRC_DIR, 'icons');

const TARGETS = ['chrome', 'firefox', 'safari'] as const;
type Target = (typeof TARGETS)[number];

const ICON_SIZES = [16, 32, 48, 128] as const;

// ---------------------------------------------------------------------------
// CRC32 (shared by PNG encoder & ZIP packager)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------
// Zero-dependency anti-aliased RGBA PNG icon renderer
// ---------------------------------------------------------------------------
function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function sdfRoundedBox(px: number, py: number, bx: number, by: number, r: number): number {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function blend(
  dst: [number, number, number, number],
  src: [number, number, number, number]
): [number, number, number, number] {
  const [sr, sg, sb, sa] = src;
  const [dr, dg, db, da] = dst;
  const outA = sa + da * (1 - sa);
  if (outA <= 1e-6) return [0, 0, 0, 0];
  return [
    (sr * sa + dr * da * (1 - sa)) / outA,
    (sg * sa + dg * da * (1 - sa)) / outA,
    (sb * sa + db * da * (1 - sa)) / outA,
    outA,
  ];
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const combined = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(combined), 0);

  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function renderIconPng(size: number): Buffer {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const aa = 1.25 / size;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // PNG filter type 0 (None)
    const ny = ((y + 0.5) / size) * 2 - 1;

    for (let x = 0; x < size; x++) {
      const nx = ((x + 0.5) / size) * 2 - 1;
      let col: [number, number, number, number] = [0, 0, 0, 0];

      // 1. Outer rounded square background (#14161c) + red accent ring (#ef4444)
      const dTile = sdfRoundedBox(nx, ny, 0.9, 0.9, 0.36);
      const tileA = clamp(0.5 - dTile / (aa * 2), 0, 1);
      if (tileA > 0) {
        col = blend(col, [20 / 255, 22 / 255, 28 / 255, tileA]);
      }

      const dBorder = Math.abs(dTile + 0.045) - 0.045;
      const borderA = clamp(0.5 - dBorder / (aa * 2), 0, 1);
      if (borderA > 0) {
        col = blend(col, [239 / 255, 68 / 255, 68 / 255, borderA]);
      }

      // 2. Mouse body outline (#f4f4f5)
      const dMouse = Math.abs(sdfRoundedBox(nx, ny, 0.4, 0.62, 0.4)) - 0.065;
      const mouseA = clamp(0.5 - dMouse / (aa * 2), 0, 1);
      if (mouseA > 0) {
        col = blend(col, [244 / 255, 244 / 255, 245 / 255, mouseA]);
      }

      // 3. Red scroll wheel pill (#ef4444)
      const dWheel = sdfRoundedBox(nx, ny + 0.2, 0.09, 0.2, 0.09);
      const wheelA = clamp(0.5 - dWheel / (aa * 2), 0, 1);
      if (wheelA > 0) {
        col = blend(col, [239 / 255, 68 / 255, 68 / 255, wheelA]);
      }

      // 4. Downward chevron below wheel
      const cx = Math.abs(nx);
      const vx = 0.17;
      const vy = -0.16;
      const wx = cx;
      const wy = ny - 0.36;
      const t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1);
      const distChev = Math.hypot(wx - t * vx, wy - t * vy) - 0.052;
      const chevA = clamp(0.5 - distChev / (aa * 2), 0, 1);
      if (chevA > 0) {
        col = blend(col, [244 / 255, 244 / 255, 245 / 255, chevA]);
      }

      const pxOffset = rowOffset + 1 + x * 4;
      raw[pxOffset] = Math.round(clamp(col[0], 0, 1) * 255);
      raw[pxOffset + 1] = Math.round(clamp(col[1], 0, 1) * 255);
      raw[pxOffset + 2] = Math.round(clamp(col[2], 0, 1) * 255);
      raw[pxOffset + 3] = Math.round(clamp(col[3], 0, 1) * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function ensureIcons(): void {
  mkdirSync(ICONS_DIR, { recursive: true });
  for (const size of ICON_SIZES) {
    writeFileSync(join(ICONS_DIR, `icon-${size}.png`), renderIconPng(size));
  }
}

// ---------------------------------------------------------------------------
// Zero-dependency ZIP writer (cross-platform, standard deflate)
// ---------------------------------------------------------------------------
function collectFiles(dir: string, baseDir = dir): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      results.push(...collectFiles(fullPath, baseDir));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

function createZip(sourceDir: string, outZipPath: string): void {
  const files = collectFiles(sourceDir);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const fullPath of files) {
    const relName = relative(sourceDir, fullPath).replace(/\\/g, '/');
    const nameBuf = Buffer.from(relName, 'utf8');
    const uncompressed = readFileSync(fullPath);
    const compressed = deflateRawSync(uncompressed, { level: 9 });
    const checksum = crc32(uncompressed);

    // Local file header (30 bytes + name)
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(8, 8); // compression: deflate
    local.writeUInt16LE(0, 10); // mod time
    local.writeUInt16LE(0, 12); // mod date
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(uncompressed.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28); // extra len

    localParts.push(local, nameBuf, compressed);

    // Central directory header (46 bytes + name)
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // version made by
    central.writeUInt16LE(20, 6); // version needed
    central.writeUInt16LE(0, 8); // flags
    central.writeUInt16LE(8, 10); // compression: deflate
    central.writeUInt16LE(0, 12); // mod time
    central.writeUInt16LE(0, 14); // mod date
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(uncompressed.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra len
    central.writeUInt16LE(0, 32); // comment len
    central.writeUInt16LE(0, 34); // disk number
    central.writeUInt16LE(0, 36); // internal attrs
    central.writeUInt32LE(0, 38); // external attrs
    central.writeUInt32LE(offset, 42);

    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  writeFileSync(outZipPath, Buffer.concat([...localParts, centralDir, eocd]));
}

// ---------------------------------------------------------------------------
// Manifest merging & target packaging
// ---------------------------------------------------------------------------
function deepMerge(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) {
    const existing = result[k];
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      existing &&
      typeof existing === 'object' &&
      !Array.isArray(existing)
    ) {
      result[k] = deepMerge(existing as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      result[k] = v;
    }
  }
  return result;
}

function buildTarget(target: Target): void {
  const baseManifest = JSON.parse(readFileSync(join(MANIFESTS_DIR, 'base.json'), 'utf8'));
  const targetManifest = JSON.parse(readFileSync(join(MANIFESTS_DIR, `${target}.json`), 'utf8'));
  const merged = deepMerge(baseManifest, targetManifest);

  const outDir = join(DIST_DIR, target);
  rmSync(outDir, { recursive: true, force: true });
  cpSync(SRC_DIR, outDir, { recursive: true });

  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(merged, null, 2)}\n`, 'utf8');

  const zipName = `dont-fuck-with-scroll-${target}.zip`;
  const zipPath = join(DIST_DIR, zipName);
  rmSync(zipPath, { force: true });
  createZip(outDir, zipPath);

  console.log(`Built ${target.padEnd(7)} -> ${relative(ROOT, outDir)}  (${zipName})`);
}

function parseTargetArg(): Target | null {
  const args = process.argv.slice(2);
  const idx = args.indexOf('--target');
  if (idx === -1) return null;
  const val = args[idx + 1] as Target | undefined;
  if (!val || !TARGETS.includes(val)) {
    console.error(`Invalid --target "${val ?? ''}". Expected one of: ${TARGETS.join(', ')}`);
    process.exit(1);
  }
  return val;
}

const selectedTarget = parseTargetArg();
ensureIcons();
mkdirSync(DIST_DIR, { recursive: true });

for (const target of selectedTarget ? [selectedTarget] : TARGETS) {
  buildTarget(target);
}
