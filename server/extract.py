"""Yüklenen tek bir dosyayı işler. Ayrı süreçte, bellek ve süre sınırıyla çalışır.

python -m server.extract GİRDİ ÇIKTI_KLASÖRÜ UZANTI [yuz]
Çıktı: result.json ve 0.jpg, 1.jpg, ...; video ve seste ayrıca audio.ogg
"""
import json
import resource
import subprocess
import sys
import zipfile
from pathlib import Path

from . import archive, model3d

MAX_TEXT = 400_000
MAX_SCAN_PAGES = 8
IMAGES = {"png", "jpg", "jpeg", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif"}
MEDIA = {"mp4", "mov", "m4v", "webm", "mkv", "avi", "3gp", "mpg", "mpeg", "wmv", "mp3", "m4a", "wav", "ogg", "oga", "opus", "aac", "flac", "wma", "amr"}
MAX_FRAMES = 10
SAFE = ["-protocol_whitelist", "file,pipe", "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,avi,mpeg,mpegts,asf,ogg,wav,mp3,flac,aac,amr"]
SLOW = MEDIA | archive.KINDS | model3d.KINDS  # arka planda işlenir
OFFICE_OLD = {"doc", "xls", "ppt", "odt", "ods", "odp", "rtf"}


def save_image(im, out: Path, i: int):
    from PIL import ImageOps
    im = ImageOps.exif_transpose(im)
    im.thumbnail((1600, 1600))
    if im.mode in ("RGBA", "LA", "P"):
        from PIL import Image
        rgba = im.convert("RGBA")
        bg = Image.new("RGB", rgba.size, "white")
        bg.paste(rgba, mask=rgba.getchannel("A"))
        im = bg
    im.convert("RGB").save(out / f"{i}.jpg", quality=88)


def pdf(path: Path, out: Path):
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(str(path))
    parts, size = [], 0
    for i in range(len(doc)):
        t = doc[i].get_textpage().get_text_range().strip()
        if t:
            parts.append(f"[Sayfa {i + 1}]\n{t}")
            size += len(t)
        if size > MAX_TEXT:
            break
    n = 0
    # Metin katmanı yoksa taranmış belgedir: sayfaları modele görsel olarak ver.
    if size < 40 * min(len(doc), 10):
        for i in range(min(len(doc), MAX_SCAN_PAGES)):
            w, h = doc[i].get_size()
            save_image(doc[i].render(scale=min(2.0, 1600 / max(w, h, 1))).to_pil(), out, i)
            n += 1
    return "\n\n".join(parts), n, n > 0 and len(doc) > n


def docx(path, _):
    import docx as d
    from docx.table import Table
    parts = []
    for b in d.Document(str(path)).iter_inner_content():
        if isinstance(b, Table):
            parts += [" | ".join(c.text.strip() for c in r.cells) for r in b.rows]
        elif b.text.strip():
            parts.append(b.text)
    return "\n".join(parts), 0, False


def xlsx(path, _):
    import openpyxl
    parts, size = [], 0
    for ws in openpyxl.load_workbook(str(path), read_only=True, data_only=True).worksheets:
        parts.append(f"[Sayfa: {ws.title}]")
        for row in ws.iter_rows(values_only=True):
            if any(v is not None for v in row):
                line = "\t".join("" if v is None else str(v) for v in row).rstrip()
                parts.append(line)
                size += len(line)
            if size > MAX_TEXT:
                return "\n".join(parts), 0, True
    return "\n".join(parts), 0, False


def pptx(path, _):
    from pptx import Presentation
    parts = []
    for i, s in enumerate(Presentation(str(path)).slides, 1):
        parts.append(f"[Slayt {i}]")
        for sh in s.shapes:
            if sh.has_text_frame and sh.text_frame.text.strip():
                parts.append(sh.text_frame.text)
            if getattr(sh, "has_table", False) and sh.has_table:
                parts += [" | ".join(c.text for c in r.cells) for r in sh.table.rows]
    return "\n".join(parts), 0, False


def html_text(raw):
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(raw, "html.parser")
    for t in soup(["script", "style"]):
        t.decompose()
    return soup.get_text("\n", strip=True)


def epub(path, _):
    parts, size = [], 0
    with zipfile.ZipFile(path) as z:
        for n in z.namelist():
            if n.lower().endswith((".xhtml", ".html", ".htm")):
                with z.open(n) as f:
                    t = html_text(f.read(5_000_000))
                parts.append(t)
                size += len(t)
                if size > MAX_TEXT:
                    break
    return "\n\n".join(parts), 0, False


def plain(path, _):
    raw = path.read_bytes()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw.decode("utf-16"), 0, False
    if b"\0" in raw[:8192]:
        raise ValueError("unsupported")
    for enc in ("utf-8-sig", "cp1254"):
        try:
            return raw.decode(enc), 0, False
        except UnicodeDecodeError:
            pass
    return raw.decode("utf-8", "replace"), 0, False


def clock(s):
    s = int(s)
    return f"{s // 3600}:{s // 60 % 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60:02}:{s % 60:02}"


def people(frames):
    """Aynı dosyadaki yüzleri kişi kişi gruplar ve karelerin üzerine numara çizer. Kimlik tespiti yapmaz;
    yüz verisi bu süreçten dışarı çıkmaz. frames: [(görsel, etiket)]. Döner: {kişi: [etiket, ...]}"""
    import cv2
    import numpy as np
    from .config import cfg
    cv2.setNumThreads(4)
    det = cv2.FaceDetectorYN.create(str(cfg.face_dir / "yunet.onnx"), "", (320, 320), 0.8)
    rec = cv2.FaceRecognizerSF.create(str(cfg.face_dir / "sface.onnx"), "")
    known, seen = [], {}  # known: kişi başına özellik toplamı
    for im, label in frames:
        det.setInputSize((im.shape[1], im.shape[0]))
        found = det.detect(im)[1]
        clean, used = im.copy(), set()
        for f in sorted(found if found is not None else [], key=lambda f: -f[2]):
            if min(f[2], f[3]) < 28:
                continue
            v = rec.feature(rec.alignCrop(clean, f))[0]
            v = v / np.linalg.norm(v)
            score = [-1 if i in used else float(v @ (k / np.linalg.norm(k))) for i, k in enumerate(known)]
            if score and max(score) > 0.363:
                i = score.index(max(score))
                known[i] = known[i] + v
            else:
                i = len(known)
                known.append(v)
            used.add(i)
            seen.setdefault(i + 1, []).append(label)
            x, y, w, h = (int(a) for a in f[:4])
            t = max(1, im.shape[1] // 400)
            cv2.rectangle(im, (x, y), (x + w, y + h), (0, 200, 255), t + 1)
            cv2.putText(im, f"Kisi {i + 1}", (max(x, 0), max(y - 6, 16)), cv2.FONT_HERSHEY_SIMPLEX, max(0.6, im.shape[1] / 1100), (0, 200, 255), t + 1)
    return seen


def media(path, out, faces):
    import cv2
    from .config import cfg
    p = subprocess.run(["ffprobe", "-v", "error", *SAFE, "-show_entries", "format=duration:stream=codec_type,disposition:stream_disposition=attached_pic", "-of", "json", str(path)],
                       check=True, capture_output=True, timeout=60)
    info = json.loads(p.stdout)
    kinds = [s["codec_type"] for s in info["streams"] if not s.get("disposition", {}).get("attached_pic")]
    length = float(info.get("format", {}).get("duration") or 0)
    if length > cfg.max_media_minutes * 60:
        raise ValueError("media_too_long")
    if "audio" in kinds:
        subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-threads", "8", *SAFE, "-i", str(path), "-map", "0:a:0", "-vn", "-t", str(cfg.max_media_minutes * 60), "-ac", "1", "-ar", "16000",
                        "-c:a", "libopus", "-b:a", "32k", str(out / "audio.ogg")], check=True, timeout=600, stdout=subprocess.DEVNULL)
    parts, frames = [f"Süre: {clock(length)}"], []
    if "video" in kinds:
        count = 1 if length < 1 else min(60 if faces else MAX_FRAMES, max(3, int(length)))
        for i in range(count):
            t = length * (i + 0.5) / count
            f = out / "frame.png"
            f.unlink(missing_ok=True)
            subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-threads", "8", *SAFE, "-ss", f"{t:.2f}", "-i", str(path), "-map", "0:v:0", "-frames:v", "1",
                            "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease", str(f)], check=False, timeout=60, stdout=subprocess.DEVNULL)
            im = cv2.imread(str(f)) if f.exists() else None
            if im is not None:
                frames.append((im, clock(t)))
        if faces:
            parts.append(describe(people(frames)))
        step = max(1, len(frames) / MAX_FRAMES)
        frames = [frames[int(i * step)] for i in range(min(MAX_FRAMES, len(frames)))]
        for i, (im, _) in enumerate(frames):
            cv2.imwrite(str(out / f"{i}.jpg"), im, [cv2.IMWRITE_JPEG_QUALITY, 85])
        parts.append("Videodan alınan kareler (görseller sırasıyla): " + ", ".join(t for _, t in frames))
    if not frames and "audio" not in kinds:
        raise ValueError("empty")
    return "\n".join(parts), len(frames), False


def describe(seen):
    if not seen:
        return "Yüz bulunamadı."
    return (f"Yüz gruplama: {len(seen)} farklı kişi bulundu. Numaralar görsellerin üzerinde çizili; yalnızca bu dosya içinde geçerlidir, kimlik bildirmez ve yanılabilir.\n"
            + "\n".join(f"Kişi {i}: {', '.join(dict.fromkeys(t))}" for i, t in seen.items()))


def main():
    src, out, ext, faces = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4:] == ["yuz"]
    resource.setrlimit(resource.RLIMIT_CPU, (600, 600) if ext in SLOW else (90, 90))
    kind, meta = "document", {}
    if ext in IMAGES:
        from PIL import Image
        import pillow_heif
        pillow_heif.register_heif_opener()
        Image.MAX_IMAGE_PIXELS = 80_000_000
        resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))
        with Image.open(src) as im:
            save_image(im, out, 0)
        text, n, cut, kind = "", 1, False, "image"
        if faces:
            import cv2
            pic = cv2.imread(str(out / "0.jpg"))
            text = describe(people([(pic, "bu görselde")]))
            cv2.imwrite(str(out / "0.jpg"), pic, [cv2.IMWRITE_JPEG_QUALITY, 88])
    elif ext in MEDIA:
        text, n, cut = media(src, out, faces)
        kind = "media"
    elif ext in archive.KINDS:
        resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))
        resource.setrlimit(resource.RLIMIT_FSIZE, (archive.MAX_TOTAL + 1_000_000,) * 2)
        text, cut, entries = archive.unpack(src, out, ext, plain, 120_000)
        n, kind, meta = 0, "archive", {"entries": entries}
    elif ext in model3d.KINDS:
        resource.setrlimit(resource.RLIMIT_AS, (12 << 30, 12 << 30))
        text, meta = model3d.inspect(src, out, ext)
        n, cut, kind = 1, False, "model"
    else:
        if ext in OFFICE_OLD:
            subprocess.run(
                ["soffice", f"-env:UserInstallation=file://{out}/lo", "--headless",
                 "--convert-to", "pdf", "--outdir", str(out), str(src)],
                check=True, timeout=75, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            src, ext = out / (src.stem + ".pdf"), "pdf"
        resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))
        fn = {"pdf": pdf, "docx": docx, "xlsx": xlsx, "xlsm": xlsx, "pptx": pptx, "epub": epub}.get(ext)
        if fn:
            text, n, cut = fn(src, out)
        else:
            text, n, cut = plain(src, out)
            if ext in ("html", "htm"):
                text = html_text(text)
    text = text.replace("\0", "")
    if not text.strip() and not n:
        raise ValueError("empty")
    (out / "result.json").write_text(json.dumps(
        {"kind": kind, "text": text[:MAX_TEXT], "images": n, "truncated": bool(cut or len(text) > MAX_TEXT), "meta": meta}))


if __name__ == "__main__":
    main()
