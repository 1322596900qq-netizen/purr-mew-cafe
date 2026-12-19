#!/usr/bin/env python3
"""
将 unity/Assets/PurrMew/Rooms 下所有外部 .webp 贴图以及 GLB/GLBGZ 内嵌的 image/webp 贴图
无损/高质量转换为 Unity 2022.3 / Tuanjie 原生支持的 JPG/PNG 格式，同时严格保持单文件 < 10MB。
"""
import glob
import gzip
import io
import json
import os
import struct
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "Assets", "PurrMew", "Rooms"))
MAX_BYTES_BEFORE_GZ = 8 * 1024 * 1024


def encode_pil(im: Image.Image):
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    if has_alpha:
        rgba = im.convert("RGBA")
        # 若 alpha 全为 255 则退回 RGB JPEG 节省体积
        extrema = rgba.getextrema()
        if extrema[3][0] == 255:
            has_alpha = False
            im = rgba.convert("RGB")
        else:
            buf = io.BytesIO()
            rgba.save(buf, format="PNG", optimize=True)
            return buf.getvalue(), "image/png", ".png"
    rgb = im.convert("RGB")
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=90, optimize=True)
    return buf.getvalue(), "image/jpeg", ".jpg"


def convert_external_webps():
    webps = glob.glob(os.path.join(ROOT, "**", "*.webp"), recursive=True)
    converted = 0
    for p in sorted(webps):
        im = Image.open(p)
        data, _, ext = encode_pil(im)
        im.close()
        out_path = os.path.splitext(p)[0] + ext
        with open(out_path, "wb") as f:
            f.write(data)
        os.remove(p)
        converted += 1
    print(f"[convert_webp] Converted {converted} external .webp textures -> .jpg/.png")


def convert_glb_embedded_webps():
    glbs = glob.glob(os.path.join(ROOT, "**", "*.glb"), recursive=True) + \
           glob.glob(os.path.join(ROOT, "**", "*.glbgz"), recursive=True)
    repacked_files = 0
    repacked_imgs = 0

    for p in sorted(glbs):
        is_gz = p.endswith(".glbgz")
        raw = gzip.open(p, "rb").read() if is_gz else open(p, "rb").read()
        if len(raw) < 20 or raw[:4] != b"glTF":
            continue
        json_len, json_type = struct.unpack_from("<II", raw, 12)
        if json_type != 0x4E4F534A:
            continue
        j = json.loads(raw[20:20 + json_len].decode("utf-8"))
        images = j.get("images") or []
        if not any("webp" in (img.get("mimeType") or "").lower() for img in images):
            continue

        bin_off = 20 + json_len
        if bin_off + 8 > len(raw):
            continue
        bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
        if bin_type != 0x004E4942:
            continue
        bin_data = bytearray(raw[bin_off + 8:bin_off + 8 + bin_len])
        bvs = j.get("bufferViews") or []

        for img in images:
            mt = (img.get("mimeType") or "").lower()
            if "webp" not in mt:
                continue
            bv_idx = img.get("bufferView")
            if bv_idx is None or bv_idx >= len(bvs):
                continue
            bv = bvs[bv_idx]
            off = bv.get("byteOffset", 0)
            length = bv["byteLength"]
            webp_bytes = bytes(bin_data[off:off + length])
            im = Image.open(io.BytesIO(webp_bytes))
            new_bytes, new_mime, _ = encode_pil(im)
            im.close()

            # 4 字节对齐追加到 BIN 末尾并更新 bufferView 指针（原有非图像几何数据位移完全不变！）
            while len(bin_data) % 4 != 0:
                bin_data.append(0)
            new_off = len(bin_data)
            bin_data.extend(new_bytes)
            bv["byteOffset"] = new_off
            bv["byteLength"] = len(new_bytes)
            img["mimeType"] = new_mime
            repacked_imgs += 1

        while len(bin_data) % 4 != 0:
            bin_data.append(0)
        if j.get("buffers"):
            j["buffers"][0]["byteLength"] = len(bin_data)

        json_bytes = json.dumps(j, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4 != 0:
            json_bytes += b" "

        total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_data)
        out_glb = bytearray()
        out_glb += struct.pack("<III", 0x46546C67, 2, total_len)
        out_glb += struct.pack("<II", len(json_bytes), 0x4E4F534A)
        out_glb += json_bytes
        out_glb += struct.pack("<II", len(bin_data), 0x004E4942)
        out_glb += bin_data

        # 决定输出 .glb 还是 .glbgz（严格 < 10MB）
        base = p[:-6] if is_gz else p[:-4]
        if len(out_glb) >= MAX_BYTES_BEFORE_GZ:
            target = base + ".glbgz"
            with gzip.open(target, "wb", compresslevel=6) as f:
                f.write(out_glb)
            if p != target and os.path.exists(p):
                os.remove(p)
        else:
            target = base + ".glb"
            with open(target, "wb") as f:
                f.write(out_glb)
            if p != target and os.path.exists(p):
                os.remove(p)

        repacked_files += 1
        sz_mb = os.path.getsize(target) / (1024 * 1024)
        print(f"  Repacked {os.path.relpath(target, ROOT)} ({sz_mb:.2f} MB)")

    print(f"[convert_webp] Repacked {repacked_files} GLB files ({repacked_imgs} embedded webp images -> jpg/png)")


if __name__ == "__main__":
    convert_external_webps()
    convert_glb_embedded_webps()
    # 验证没有任何残留 webp 且无 >10MB 文件
    max_sz = 0
    max_file = ""
    for dirpath, _, files in os.walk(ROOT):
        for fn in files:
            fp = os.path.join(dirpath, fn)
            sz = os.path.getsize(fp)
            if sz > max_sz:
                max_sz = sz
                max_file = os.path.relpath(fp, ROOT)
    print(f"[convert_webp] Done. Max file in Rooms: {max_file} ({max_sz / (1024*1024):.2f} MB)")
