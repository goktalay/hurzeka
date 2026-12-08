"""Yüklenen tek bir dosyayı işler. Ayrı süreçte, bellek ve süre sınırıyla çalışır.

python -m server.extract GİRDİ ÇIKTI_KLASÖRÜ UZANTI
Çıktı: result.json ve 0.jpg, 1.jpg, ...
"""
import json
import resource
import subprocess
import sys
import zipfile
from pathlib import Path

MAX_TEXT = 400_000
MAX_SCAN_PAGES = 8
IMAGES = {"png", "jpg", "jpeg", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif"}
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


def main():
    src, out, ext = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
    resource.setrlimit(resource.RLIMIT_CPU, (90, 90))
    kind = "document"
    if ext in IMAGES:
        from PIL import Image
        import pillow_heif
        pillow_heif.register_heif_opener()
        Image.MAX_IMAGE_PIXELS = 80_000_000
        resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))
        with Image.open(src) as im:
            save_image(im, out, 0)
        text, n, cut, kind = "", 1, False, "image"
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
        {"kind": kind, "text": text[:MAX_TEXT], "images": n, "truncated": bool(cut or len(text) > MAX_TEXT)}))


if __name__ == "__main__":
    main()
