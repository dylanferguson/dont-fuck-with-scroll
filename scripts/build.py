#!/usr/bin/env python3
"""
Multi-browser build script for Don't Fuck With Scroll.
Generates crisp RGBA PNG icons (zero dependencies) and builds:
  - dist/chrome  (+ dist/dont-fuck-with-scroll-chrome.zip)
  - dist/firefox (+ dist/dont-fuck-with-scroll-firefox.zip)
  - dist/safari  (+ dist/dont-fuck-with-scroll-safari.zip)
"""

import argparse
import json
import math
import shutil
import struct
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
MANIFESTS_DIR = ROOT / "manifests"
DIST_DIR = ROOT / "dist"
ICONS_DIR = SRC_DIR / "icons"

TARGETS = ("chrome", "firefox", "safari")
ICON_SIZES = (16, 32, 48, 128)


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def sdf_rounded_box(px: float, py: float, bx: float, by: float, r: float) -> float:
    qx = abs(px) - bx + r
    qy = abs(py) - by + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def blend(dst: tuple[float, float, float, float], src: tuple[float, float, float, float]):
    sr, sg, sb, sa = src
    dr, dg, db, da = dst
    out_a = sa + da * (1.0 - sa)
    if out_a <= 1e-6:
        return (0.0, 0.0, 0.0, 0.0)
    out_r = (sr * sa + dr * da * (1.0 - sa)) / out_a
    out_g = (sg * sa + dg * da * (1.0 - sa)) / out_a
    out_b = (sb * sa + db * da * (1.0 - sa)) / out_a
    return (out_r, out_g, out_b, out_a)


def render_icon_png(size: int) -> bytes:
    """Render an anti-aliased RGBA PNG icon of a bold scroll mouse in a red-ringed dark tile."""
    raw = bytearray()
    aa = 1.25 / size  # smooth anti-aliasing width in normalized [0..1] coords

    for y in range(size):
        raw.append(0)  # PNG filter type 0 (None)
        ny = (y + 0.5) / size * 2.0 - 1.0  # [-1, 1]
        for x in range(size):
            nx = (x + 0.5) / size * 2.0 - 1.0  # [-1, 1]
            col = (0.0, 0.0, 0.0, 0.0)

            # 1. Outer rounded square background (#14161c) + red border (#ef4444)
            d_tile = sdf_rounded_box(nx, ny, 0.90, 0.90, 0.36)
            tile_a = clamp(0.5 - d_tile / (aa * 2.0), 0.0, 1.0)
            if tile_a > 0.0:
                col = blend(col, (20 / 255, 22 / 255, 28 / 255, tile_a))

            # Red accent border ring
            d_border = abs(d_tile + 0.045) - 0.045
            border_a = clamp(0.5 - d_border / (aa * 2.0), 0.0, 1.0)
            if border_a > 0.0:
                col = blend(col, (239 / 255, 68 / 255, 68 / 255, border_a))

            # 2. Mouse body outline (#f4f4f5)
            d_mouse = abs(sdf_rounded_box(nx, ny, 0.40, 0.62, 0.40)) - 0.065
            mouse_a = clamp(0.5 - d_mouse / (aa * 2.0), 0.0, 1.0)
            if mouse_a > 0.0:
                col = blend(col, (244 / 255, 244 / 255, 245 / 255, mouse_a))

            # 3. Red scroll wheel pill (#ef4444)
            d_wheel = sdf_rounded_box(nx, ny + 0.20, 0.09, 0.20, 0.09)
            wheel_a = clamp(0.5 - d_wheel / (aa * 2.0), 0.0, 1.0)
            if wheel_a > 0.0:
                col = blend(col, (239 / 255, 68 / 255, 68 / 255, wheel_a))

            # 4. Crisp downward chevron below wheel (native scroll indicator)
            # Two segments: (-0.17, 0.20) -> (0, 0.36) and (0, 0.36) -> (0.17, 0.20)
            cx = abs(nx)
            cy = ny
            # Project onto segment (0, 0.36) -> (0.17, 0.20)
            vx, vy = 0.17, -0.16
            wx, wy = cx - 0.0, cy - 0.36
            t = clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0.0, 1.0)
            dist_chev = math.hypot(wx - t * vx, wy - t * vy) - 0.052
            chev_a = clamp(0.5 - dist_chev / (aa * 2.0), 0.0, 1.0)
            if chev_a > 0.0:
                col = blend(col, (244 / 255, 244 / 255, 245 / 255, chev_a))

            raw.extend(
                (
                    int(round(clamp(col[0], 0.0, 1.0) * 255)),
                    int(round(clamp(col[1], 0.0, 1.0) * 255)),
                    int(round(clamp(col[2], 0.0, 1.0) * 255)),
                    int(round(clamp(col[3], 0.0, 1.0) * 255)),
                )
            )

    def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", idat)
        + png_chunk(b"IEND", b"")
    )


def ensure_icons():
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    for size in ICON_SIZES:
        out_path = ICONS_DIR / f"icon-{size}.png"
        out_path.write_bytes(render_icon_png(size))


def deep_merge(base: dict, override: dict) -> dict:
    result = dict(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(result.get(k), dict):
            result[k] = deep_merge(result[k], v)
        else:
            result[k] = v
    return result


def build_target(target: str):
    base_manifest = json.loads((MANIFESTS_DIR / "base.json").read_text("utf-8"))
    target_manifest = json.loads((MANIFESTS_DIR / f"{target}.json").read_text("utf-8"))
    merged = deep_merge(base_manifest, target_manifest)

    out_dir = DIST_DIR / target
    if out_dir.exists():
        shutil.rmtree(out_dir)
    shutil.copytree(SRC_DIR, out_dir)

    (out_dir / "manifest.json").write_text(json.dumps(merged, indent=2) + "\n", encoding="utf-8")

    zip_path = DIST_DIR / f"dont-fuck-with-scroll-{target}.zip"
    if zip_path.exists():
        zip_path.unlink()

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(out_dir.rglob("*")):
            if file_path.is_file():
                zf.write(file_path, file_path.relative_to(out_dir))

    print(f"Built {target:7s} -> {out_dir.relative_to(ROOT)}  ({zip_path.name})")


def main():
    parser = argparse.ArgumentParser(description="Build Don't Fuck With Scroll for Chrome, Firefox, and Safari.")
    parser.add_argument("--target", choices=TARGETS, help="Build only a specific browser target.")
    args = parser.parse_args()

    ensure_icons()
    DIST_DIR.mkdir(parents=True, exist_ok=True)

    targets = (args.target,) if args.target else TARGETS
    for target in targets:
        build_target(target)


if __name__ == "__main__":
    main()
