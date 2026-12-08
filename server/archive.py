"""Sıkıştırılmış dosyaları güvenle açar. Yalnızca server.extract sürecinde çalışır.

Arşivdeki yollar diske hiç uygulanmaz: her dosya a/0, a/1, ... adıyla, çalıştırma izni olmadan yazılır.
Bağlantılar ve aygıt dosyaları atlanır, iç içe arşivler kendiliğinden açılmaz.
"""
import io
import locale
import zipfile
from pathlib import Path, PurePosixPath

KINDS = {"zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "tbz2", "xz", "txz", "zst", "cab", "iso"}
MAX_ENTRIES = 3000
MAX_TOTAL = 400_000_000
SKIP = {"node_modules", ".git", "__pycache__", ".venv", "dist", "build", "__MACOSX"}


def clean(name):
    """Gösterim ve yeniden paketleme için güvenli göreli yol."""
    parts = [p for p in str(name).replace("\\", "/").split("/") if p not in ("", ".", "..")]
    return "".join(c for c in "/".join(parts) if c.isprintable() and c not in ':*?"<>|')[:300]


def unpack(path: Path, out: Path, ext, plain, limit):
    """Döner: (modele verilecek metin, kırpıldı mı, [{name, size}])"""
    import libarchive
    locale.setlocale(locale.LC_CTYPE, "C.UTF-8")
    (out / "a").mkdir()
    entries, total = [], 0
    raw = ext in ("gz", "bz2", "xz", "zst")
    try:
        with libarchive.file_reader(str(path), format_name="all") as ar:
            for e in ar:
                name = clean(e.pathname)
                if e.isfile and name and not e.issym and not e.islnk:
                    if len(entries) >= MAX_ENTRIES:
                        raise ValueError("archive_too_big")
                    size = 0
                    with (out / "a" / str(len(entries))).open("wb") as f:
                        for block in e.get_blocks():
                            size += len(block)
                            total += len(block)
                            if total > MAX_TOTAL:
                                raise ValueError("archive_too_big")
                            f.write(block)
                    entries.append({"name": name, "size": size})
    except libarchive.exception.ArchiveError:
        if not raw:
            raise ValueError("archive_unreadable")  # bozuk ya da parolalı
        entries, total = [], 0
    if not entries and raw:  # tek dosyalık sıkıştırma
        import bz2
        import gzip
        import lzma
        op = {"gz": gzip.open, "bz2": bz2.open, "xz": lzma.open}.get(ext)
        if not op:
            raise ValueError("unsupported")
        with op(path) as src, (out / "a" / "0").open("wb") as f:
            while block := src.read(1 << 20):
                total += len(block)
                if total > MAX_TOTAL:
                    raise ValueError("archive_too_big")
                f.write(block)
        entries = [{"name": "dosya", "size": total}]
    if not entries:
        raise ValueError("empty")
    order = sorted(range(len(entries)), key=lambda i: entries[i]["name"].lower())
    lines = [f"Arşiv: {len(entries)} dosya, açılmış hâli {total / 1e6:.1f} MB. İçindekiler:"]
    lines += [f'- {entries[i]["name"]} ({entries[i]["size"]} bayt)' for i in order[:600]]
    if len(order) > 600:
        lines.append(f"... ve {len(order) - 600} dosya daha")
    text, left_out = "\n".join(lines), 0
    for i in order:
        n, size = entries[i]["name"], entries[i]["size"]
        if not size or SKIP & set(PurePosixPath(n).parts):
            continue
        if size > 200_000 or len(text) + size > limit:
            left_out += 1
            continue
        try:
            body = plain(out / "a" / str(i), None)[0]
        except ValueError:
            left_out += 1
            continue
        text += f"\n\n=== {n} ===\n{body}"
    if left_out:
        text += f"\n\n({left_out} dosyanın içeriği burada yok: metin değil ya da çok büyük. Kullanıcı bunları arşiv penceresinden tek tek ekleyebilir.)"
    return text, left_out > 0, entries


def repack(files: list[tuple[str, bytes | Path]]) -> bytes:
    """Yanıttaki dosyaları, varsa özgün arşivin değişmeyen dosyalarıyla birlikte zip yapar."""
    buf, seen = io.BytesIO(), set()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in files:
            name = clean(name) or "dosya"
            if name.lower() in seen:
                continue
            seen.add(name.lower())
            if isinstance(data, Path):
                z.write(data, name)
            else:
                z.writestr(name, data)
    return buf.getvalue()
