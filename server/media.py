"""Medya stüdyosu: modelin yazdığı işlem listesini üyenin yüklediği görsel, video ve ses dosyalarına uygular.
Model kod çalıştırmaz; yalnızca aşağıdaki sabit işlemler vardır. Yapay zekâ ile içerik üretilmez: eldeki dosyalar düzenlenir, birleştirilir."""
import json
import re
import subprocess
import threading
from pathlib import Path

from .config import cfg

IMAGE_OUT = {"png", "jpg", "jpeg", "webp"}
VIDEO_OUT = {"mp4", "webm"}
AUDIO_OUT = {"mp3", "wav", "ogg", "m4a"}
MIME = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif", "mp4": "video/mp4", "webm": "video/webm",
        "mp3": "audio/mpeg", "wav": "audio/wav", "ogg": "audio/ogg", "m4a": "audio/mp4"}
# Yanıttaki medya bloğu:  :::medya sonuc.png\n kaynak: foto.jpg\n arkaplan-kaldir\n:::
BLOCK = re.compile(r"^:::medya[ \t]+([^\n]+?\.(png|jpe?g|webp|gif|mp4|webm|mp3|wav|ogg|m4a))[ \t]*\n(.*?)\n:::[ \t]*$", re.M | re.S | re.I)
SAFE = ["-protocol_whitelist", "file,pipe"]
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
MAX_SECONDS = 600   # üretilen video ve sesin en uzun süresi
MAX_SIDE = 4096     # üretilen görselin en uzun kenarı
VIDEO_SIDE = 1280   # üretilen videonun en uzun kenarı
PROMPT = """Kullanıcının yüklediği görsel, video ve ses dosyalarını düzenleyebilir, onlardan yeni görsel, video ve ses oluşturabilirsin. Bunun için şu bloğu yaz; sistem işlemleri uygular ve sonucu sohbette gösterir:
:::medya sonuc.png
kaynak: foto.jpg
arkaplan-kaldir
:::
İlk satırda çıktının adı ve uzantısı (png, jpg, webp, gif, mp4, webm, mp3, wav, ogg, m4a), sonra bir ya da birkaç "kaynak:" satırı (ekteki dosyanın <ek ad="..."> içindeki adı ya da bu sohbette daha önce ürettiğin çıktının adı), sonra her satırda bir işlem. İşlemler yazıldıkları sırayla uygulanır. Bloğu kod çitine alma.
Görsel işlemleri: arkaplan-kaldir | arkaplan: #ffffff (ya da "bulanik", ya da başka bir kaynak adı) | kirp: x y genişlik yükseklik (piksel ya da %) | kirp: 1:1 (oran, ortadan) | boyut: 1080x1080 (ya da 800, ya da 50%) | dondur: 90 | cevir: yatay | yuz-cerceve: kirmizi 6 | yuz-bulanik | yuz-kirp | cerceve: x y genişlik yükseklik kirmizi 6 | yazi: "metin" konum=alt boyut=48 renk=beyaz | parlaklik: 1.2 | kontrast: 1.2 | doygunluk: 1.3 | keskinlik: 2 | bulanik: 6 | gri | sepya | negatif | kenarlik: 24 beyaz | yuvarlak: 40 | birlestir: yatay (ya da dikey, izgara; birden çok kaynakla kolaj)
Video işlemleri (mp4, webm, gif): kes: 00:05 00:20 | hiz: 1.5 | boyut: 1280x720 | dondur: 90 | cevir: yatay | gri | parlaklik: 1.1 | kontrast: 1.1 | yazi: "metin" konum=alt | sessiz | ses: muzik.mp3 (sesi bu kaynakla değiştir) | ses-seviyesi: 1.5 | solma | sure: 3 (görsel kaynak videoda kaç saniye dursun). Birden çok kaynak (video ya da görsel) sırayla uç uca eklenir; görsellerden slayt videosu böyle yapılır. Videodan tek kare almak için çıktıyı png/jpg yap ve "kare: 00:07" yaz.
Ses işlemleri (mp3, wav, ogg, m4a): kaynak video ise sesi ayrılır. kes: 00:05 00:20 | hiz: 1.25 | ses-seviyesi: 1.5 | solma | normalize | karistir (birden çok kaynağı üst üste bindirir; yazmazsan uç uca eklenir)
Kurallar: Koordinatları bilmiyorsan % kullan. Yüzle ilgili işlerde koordinat tahmin etme, yuz-cerceve / yuz-bulanik / yuz-kirp kullan; yüzleri sistem bulur. "Görsel gösteremem", "dosya üretemem" deme; isteği bu blokla yerine getir ve blok dışında bir iki cümleyle ne yaptığını söyle. Sıfırdan resim ya da video çizemezsin: kaynak dosya yoksa bunu söyle ve kullanıcıdan dosya iste."""
COLORS = {"beyaz": "#ffffff", "siyah": "#000000", "kirmizi": "#e53935", "yesil": "#2e9e4f", "mavi": "#1e73e8", "sari": "#fdd835", "turuncu": "#ff5a2f", "mor": "#8e44ad", "pembe": "#ec5fa4",
          "gri": "#808080", "lacivert": "#14285a", "kahverengi": "#795548", "turkuaz": "#1abc9c", "white": "#ffffff", "black": "#000000", "red": "#e53935", "green": "#2e9e4f",
          "blue": "#1e73e8", "yellow": "#fdd835", "orange": "#ff5a2f", "purple": "#8e44ad", "pink": "#ec5fa4", "gray": "#808080", "grey": "#808080"}
FOLD = str.maketrans("çğıöşüâîû", "cgiosuaiu")
slots = threading.Semaphore(2)  # aynı anda en çok iki üretim
_net = None
_net_lock = threading.Lock()


class MediaError(Exception):
    """Üyeye gösterilecek hata kodu (e_media_*)."""


def find(content: str):
    return [(m[1].strip(), m[2].lower().replace("jpeg", "jpg"), m[3]) for m in BLOCK.finditer(content)]


def fold(s: str) -> str:
    return s.strip().replace("İ", "i").lower().translate(FOLD)


def parse(body: str):
    """(kaynak adları, [(işlem, [değerler], {ad: değer})])"""
    sources, ops = [], []
    for line in body.splitlines():
        line = line.strip().lstrip("-*• ").strip()
        if not line or line.startswith("#"):
            continue
        head, _, rest = line.partition(":")
        if " " in head.strip() and not rest:  # "kirp 10 10 80 80" gibi iki noktasız yazım
            head, _, rest = line.partition(" ")
        op = re.sub(r"[\s_\-]", "", fold(head))
        rest = rest.strip()
        if op in ("kaynak", "kaynaklar", "source"):
            sources += [x.strip().strip('"“”') for x in rest.split(",") if x.strip()]
            continue
        args, kw = [], {}
        for q1, q2, word in re.findall(r'"([^"]*)"|“([^”]*)”|(\S+)', rest):
            if word and "=" in word:
                k, _, v = word.partition("=")
                kw[fold(k)] = v.strip('"')
            else:
                args.append(q1 or q2 or word)
        if len(ops) < 40:
            ops.append((op, args, kw))
    return sources[:12], ops


def color(v, default="#ff5a2f"):
    v = fold(v or "")
    if re.fullmatch(r"#[0-9a-f]{6}", v):
        return v
    if re.fullmatch(r"#[0-9a-f]{3}", v):
        return "#" + "".join(c * 2 for c in v[1:])
    return COLORS.get(v, default)


def num(v, default, low, high):
    try:
        return min(max(float(str(v).replace(",", ".").rstrip("%x°")), low), high)
    except (TypeError, ValueError):
        return default


def length(v, total):
    """'25%' ya da '120' -> piksel."""
    s = str(v).strip()
    return round(num(s, 0, 0, 100) * total / 100) if s.endswith("%") else round(num(s, 0, 0, 100000))


def seconds(v):
    """'01:02:03', '02:05', '7.5' -> saniye"""
    try:
        t = 0.0
        for part in str(v).replace(",", ".").split(":"):
            t = t * 60 + float(part)
        return max(t, 0.0)
    except ValueError:
        raise MediaError("media_op")


def probe(path):
    p = subprocess.run(["ffprobe", "-v", "error", *SAFE, "-show_entries", "format=duration:stream=codec_type,width,height:stream_disposition=attached_pic", "-of", "json", str(path)],
                       capture_output=True, timeout=60)
    if p.returncode:
        raise MediaError("media_source")
    info = json.loads(p.stdout)
    streams = [s for s in info.get("streams", []) if not s.get("disposition", {}).get("attached_pic")]
    video = next((s for s in streams if s["codec_type"] == "video"), None)
    return {"length": float(info.get("format", {}).get("duration") or 0), "video": bool(video), "audio": any(s["codec_type"] == "audio" for s in streams),
            "w": video and video.get("width") or 0, "h": video and video.get("height") or 0}


def ffmpeg(args, timeout=900):
    p = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-threads", "8", *args], capture_output=True, timeout=timeout)
    if p.returncode:
        raise MediaError("media_build")


def keep_source(src: Path, out: Path):
    """Yüklenen görselin düzenlemeye uygun kopyası: saydamlık korunur, uzun kenar 3000 pikseli geçmez. Döner: ("src.png",) ya da ()."""
    try:
        from PIL import Image, ImageOps
        im = ImageOps.exif_transpose(Image.open(src))
        im.thumbnail((3000, 3000))
        if im.mode in ("RGBA", "LA", "P") and "A" in im.convert("RGBA").getbands() and im.convert("RGBA").getextrema()[3][0] < 255:
            im.convert("RGBA").save(out / "src.png")
            return ("src.png",)
        im.convert("RGB").save(out / "src.jpg", quality=93)
        return ("src.jpg",)
    except Exception:
        return ()


# ---------- görsel

def matte(im):
    """Öndeki nesnenin maskesi (L). Model: IS-Net genel kullanım, OpenCV ile çalışır."""
    import cv2
    import numpy as np
    from PIL import Image
    global _net
    with _net_lock:
        if _net is None:
            path = cfg.matte_dir / "isnet.onnx"
            if not path.exists():
                raise MediaError("media_no_matte")
            _net = cv2.dnn.readNetFromONNX(str(path))
        rgb = np.asarray(im.convert("RGB"))
        _net.setInput(cv2.dnn.blobFromImage(rgb, 1 / 255.0, (1024, 1024), (127.5, 127.5, 127.5), swapRB=False))
        m = _net.forward()[0, 0]
    m = (m - m.min()) / (m.max() - m.min() + 1e-8)
    return Image.fromarray((m * 255).astype("uint8")).resize(im.size, Image.LANCZOS)


def faces(im):
    """Yüz kutuları [(x, y, g, y)], büyükten küçüğe."""
    import cv2
    import numpy as np
    rgb = np.asarray(im.convert("RGB"))[:, :, ::-1].copy()
    h, w = rgb.shape[:2]
    det = cv2.FaceDetectorYN.create(str(cfg.face_dir / "yunet.onnx"), "", (w, h), 0.6)
    _, found = det.detect(rgb)
    boxes = [(max(int(f[0]), 0), max(int(f[1]), 0), int(f[2]), int(f[3])) for f in (found if found is not None else [])]
    return sorted((b for b in boxes if b[2] > 4 and b[3] > 4), key=lambda b: -b[2] * b[3])


def draw_text(im, text, kw):
    from PIL import ImageDraw, ImageFont
    w, h = im.size
    size = int(num(kw.get("boyut"), max(h / 14, 18), 8, 600))
    font = ImageFont.truetype(FONT, size)
    d = ImageDraw.Draw(im)
    lines, line = [], ""
    for word in text[:400].split():  # genişliğe sığmayan yazı alt satıra geçer
        if line and d.textlength(line + " " + word, font=font) > w * 0.92:
            lines.append(line)
            line = word
        else:
            line = (line + " " + word).strip()
    text = "\n".join(lines + [line])
    box = d.multiline_textbbox((0, 0), text, font=font, align="center", stroke_width=max(size // 14, 1))
    tw, th = box[2] - box[0], box[3] - box[1]
    where, pad = fold(kw.get("konum", "alt")), round(h * 0.05)
    if re.fullmatch(r"[\d.]+%?,[\d.]+%?", where):
        a, b = where.split(",")
        x, y = length(a, w), length(b, h)
    else:
        x = pad if "sol" in where else w - tw - pad if "sag" in where else (w - tw) // 2
        y = pad if "ust" in where else (h - th) // 2 if "orta" in where else h - th - pad
    fill = color(kw.get("renk"), "#ffffff")
    d.multiline_text((x - box[0], y - box[1]), text, font=font, fill=fill, align="center", stroke_width=max(size // 14, 1),
                     stroke_fill="#000000" if fill != "#000000" else "#ffffff")


def collage(ims, how):
    from PIL import Image
    how = fold(how or "yatay")
    if "izgara" in how or "grid" in how:
        cols = 2 if len(ims) <= 4 else 3
        cell = min(1200, max(i.width for i in ims))
        rows = -(-len(ims) // cols)
        out = Image.new("RGBA", (cols * cell, rows * cell), "#ffffff")
        for n, i in enumerate(ims):
            from PIL import ImageOps
            out.paste(ImageOps.fit(i, (cell, cell)), ((n % cols) * cell, (n // cols) * cell))
        return out
    if "dikey" in how:
        w = min(i.width for i in ims)
        ims = [i.resize((w, max(round(i.height * w / i.width), 1))) for i in ims]
        out = Image.new("RGBA", (w, sum(i.height for i in ims)), "#ffffff")
        y = 0
        for i in ims:
            out.paste(i, (0, y))
            y += i.height
        return out
    h = min(i.height for i in ims)
    ims = [i.resize((max(round(i.width * h / i.height), 1), h)) for i in ims]
    out = Image.new("RGBA", (sum(i.width for i in ims), h), "#ffffff")
    x = 0
    for i in ims:
        out.paste(i, (x, 0))
        x += i.width
    return out


def load_image(kind, path, work, at=0.0):
    from PIL import Image, ImageOps
    if kind == "video":
        frame = work / f"frame-{abs(hash((str(path), at)))}.png"
        ffmpeg([*SAFE, "-ss", f"{at:.2f}", "-i", str(path), "-map", "0:v:0", "-frames:v", "1", str(frame)], 120)
        path = frame
    elif kind != "image":
        raise MediaError("media_source")
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
    im.thumbnail((MAX_SIDE, MAX_SIDE))
    return im


def image(ext, sources, ops, work, out):
    from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps
    at = next((seconds(a[0]) for op, a, _ in ops if op == "kare" and a), 0.0)
    ims = [load_image(k, p, work, at) for _, k, p in sources]
    how = next((a[0] if a else "yatay" for op, a, _ in ops if op in ("birlestir", "kolaj")), None)
    im = collage(ims, how) if len(ims) > 1 and (how or ext != "gif") else ims[0]
    cut = False  # arka plan kaldırıldı mı
    for op, a, kw in ops:
        w, h = im.size
        if op in ("arkaplankaldir", "arkaplansil", "arkaplanikaldir", "arkaplanisil"):
            im.putalpha(matte(im))
            cut = True
        elif op in ("arkaplan", "arkaplanrenk", "arkaplanbulanik"):
            if not cut:
                im.putalpha(matte(im))
                cut = True
            what = "bulanik" if op == "arkaplanbulanik" else (a[0] if a else "beyaz")
            other = next((s for s in sources if s[0].casefold() == what.casefold()), None)
            if fold(what).startswith("bulan"):
                back = im.copy()
                back.putalpha(255)
                back = back.filter(ImageFilter.GaussianBlur(num(a[1] if len(a) > 1 else None, max(w, h) / 60, 1, 200)))
            elif other:
                back = ImageOps.fit(load_image(other[1], other[2], work), (w, h))
            else:
                back = Image.new("RGBA", (w, h), color(what, "#ffffff"))
            back.alpha_composite(im)
            im = back
        elif op in ("kirp", "kes") and a:
            if ":" in a[0] or fold(a[0]) == "kare":
                rw, _, rh = ("1:1" if fold(a[0]) == "kare" else a[0]).partition(":")
                r = num(rw, 1, 0.05, 100) / num(rh, 1, 0.05, 100)
                nw, nh = (w, round(w / r)) if w / h < r else (round(h * r), h)
                im = im.crop(((w - nw) // 2, (h - nh) // 2, (w - nw) // 2 + nw, (h - nh) // 2 + nh))
            elif len(a) >= 4:
                x, y, cw, ch = length(a[0], w), length(a[1], h), length(a[2], w), length(a[3], h)
                x, y = min(x, w - 1), min(y, h - 1)
                im = im.crop((x, y, min(x + max(cw, 1), w), min(y + max(ch, 1), h)))
        elif op in ("boyut", "olcek", "boyutlandir") and a:
            s = a[0].lower().replace("×", "x")
            if s.endswith("%"):
                f = num(s, 100, 1, 400) / 100
                nw, nh = w * f, h * f
            elif "x" in s:
                nw, nh = (num(v, 0, 1, MAX_SIDE) for v in s.split("x")[:2])
            else:
                nw = num(s, w, 1, MAX_SIDE)
                nh = h * nw / w
            nw, nh = min(max(round(nw), 1), MAX_SIDE), min(max(round(nh), 1), MAX_SIDE)
            im = ImageOps.fit(im, (nw, nh)) if "x" in s and fold(kw.get("kip", "doldur")) != "sigdir" else im.resize((nw, nh))
        elif op == "dondur":
            im = im.rotate(-num(a[0] if a else 90, 90, -360, 360), expand=True)
        elif op in ("cevir", "aynala"):
            im = ImageOps.flip(im) if a and fold(a[0]).startswith("dik") else ImageOps.mirror(im)
        elif op in ("yuzcerceve", "yuzcercevele", "yuzisaretle", "yuzbulanik", "yuzbulaniklastir", "yuzkirp"):
            found = faces(im)
            if not found:
                raise MediaError("media_no_face")
            if op == "yuzkirp":
                x, y, fw, fh = found[0]
                pad = num(a[0] if a else None, 60, 0, 300) / 100
                im = im.crop((max(round(x - fw * pad), 0), max(round(y - fh * pad), 0), min(round(x + fw * (1 + pad)), w), min(round(y + fh * (1 + pad)), h)))
            elif op.startswith("yuzbulan"):
                for x, y, fw, fh in found:
                    box = (max(x - fw // 8, 0), max(y - fh // 8, 0), min(x + fw + fw // 8, w), min(y + fh + fh // 8, h))
                    im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(max(fw / 5, 6))), box)
            else:
                thick = int(num(next((v for v in a if re.fullmatch(r"[\d.]+", v)), None), max(min(w, h) / 150, 3), 1, 80))
                c = color(next((v for v in a if not re.fullmatch(r"[\d.]+", v)), kw.get("renk")), "#e53935")
                d = ImageDraw.Draw(im)
                for x, y, fw, fh in found:
                    d.rectangle((x - fw // 10, y - fh // 10, x + fw + fw // 10, y + fh + fh // 10), outline=c, width=thick)
        elif op in ("cerceve", "kutu", "dikdortgen") and len(a) >= 4:
            x, y, cw, ch = length(a[0], w), length(a[1], h), length(a[2], w), length(a[3], h)
            ImageDraw.Draw(im).rectangle((x, y, x + cw, y + ch), outline=color(a[4] if len(a) > 4 else kw.get("renk"), "#e53935"),
                                         width=int(num(a[5] if len(a) > 5 else kw.get("kalinlik"), max(min(w, h) / 150, 3), 1, 80)))
        elif op in ("yazi", "metin") and a:
            draw_text(im, " ".join(a), kw)
        elif op in ("parlaklik", "kontrast", "doygunluk", "keskinlik"):
            tool = {"parlaklik": ImageEnhance.Brightness, "kontrast": ImageEnhance.Contrast, "doygunluk": ImageEnhance.Color, "keskinlik": ImageEnhance.Sharpness}[op]
            alpha = im.getchannel("A")
            im = tool(im.convert("RGB")).enhance(num(a[0] if a else None, 1.2, 0, 4)).convert("RGBA")
            im.putalpha(alpha)
        elif op in ("gri", "siyahbeyaz", "sepya", "negatif"):
            alpha = im.getchannel("A")
            g = ImageOps.grayscale(im.convert("RGB"))
            im = (ImageOps.colorize(g, "#2b1d0e", "#fff1d6") if op == "sepya" else ImageOps.invert(im.convert("RGB")) if op == "negatif" else g).convert("RGBA")
            im.putalpha(alpha)
        elif op in ("bulanik", "bulaniklastir"):
            im = im.filter(ImageFilter.GaussianBlur(num(a[0] if a else None, 6, 0.5, 200)))
        elif op == "kenarlik":
            im = ImageOps.expand(im, int(num(a[0] if a else None, 24, 1, 600)), color(a[1] if len(a) > 1 else kw.get("renk"), "#ffffff"))
        elif op in ("yuvarlak", "yuvarlat"):
            mask = Image.new("L", im.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), int(num(a[0] if a else None, min(w, h) / 10, 1, min(w, h) / 2)), fill=255)
            from PIL import ImageChops
            im.putalpha(ImageChops.multiply(im.getchannel("A"), mask))
        if max(im.size) > MAX_SIDE:
            im.thumbnail((MAX_SIDE, MAX_SIDE))
    if ext == "jpg":
        flat = Image.new("RGB", im.size, "#ffffff")
        flat.paste(im, mask=im.getchannel("A"))
        flat.save(out, "JPEG", quality=92)
    else:
        im.save(out, "WEBP" if ext == "webp" else "PNG", **({"quality": 92} if ext == "webp" else {}))


def gif(sources, ops, work, out):
    from PIL import ImageOps
    if sources[0][1] == "video":
        a = next((a for op, a, _ in ops if op == "kes" and len(a) >= 2), None)
        start, end = (seconds(a[0]), seconds(a[1])) if a else (0.0, 8.0)
        width = int(num(next((a[0] for op, a, _ in ops if op == "boyut" and a), None), 480, 80, 800))
        ffmpeg([*SAFE, "-ss", f"{start:.2f}", "-t", f"{min(max(end - start, 0.2), 20):.2f}", "-i", str(sources[0][2]),
                "-vf", f"fps=12,scale={width}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse", str(out)], 300)
        return
    ims = [load_image(k, p, work) for _, k, p in sources]
    size = (min(ims[0].width, 800), round(ims[0].height * min(ims[0].width, 800) / ims[0].width))
    frames = [ImageOps.fit(i, size).convert("RGB") for i in ims]
    hold = num(next((a[0] for op, a, _ in ops if op == "sure" and a), None), 0.8, 0.05, 10)
    frames[0].save(out, "GIF", save_all=True, append_images=frames[1:], duration=int(hold * 1000), loop=0)


# ---------- video ve ses

def atempo(f):
    """atempo 0.5–2 arasında çalışır; daha fazlası zincirlenir."""
    parts = []
    while f > 2:
        parts.append("atempo=2")
        f /= 2
    while f < 0.5:
        parts.append("atempo=0.5")
        f /= 0.5
    return ",".join(parts + [f"atempo={f:.4f}"])


def even(v):
    return max(int(v) // 2 * 2, 2)


def video(ext, sources, ops, work, out):
    info = {p: probe(p) for _, k, p in sources if k != "image"}
    music = next((a[0] for op, a, _ in ops if op == "ses" and a), None)
    track = next((s for s in sources if music and s[0].casefold() == music.casefold()), None)
    clips = [s for s in sources if s is not track and (s[1] == "image" or info[s[2]]["video"])]
    if not clips:
        raise MediaError("media_source")
    size = next((a[0].lower().replace("×", "x") for op, a, _ in ops if op == "boyut" and a and "x" in a[0].lower().replace("×", "x")), None)
    first = clips[0]
    if size:
        w, h = (num(v, 720, 16, 1920) for v in size.split("x")[:2])
    elif first[1] == "image":
        from PIL import Image
        with Image.open(first[2]) as im:
            w, h = im.size
    else:
        w, h = info[first[2]]["w"], info[first[2]]["h"]
    scale = min(1, (1920 if size else VIDEO_SIDE) / max(w, h, 1))
    w, h = even(w * scale), even(h * scale)
    hold = num(next((a[0] for op, a, _ in ops if op == "sure" and a), None), 3, 0.2, 60)
    fit = f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=30,format=yuv420p"
    enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2", "-movflags", "+faststart"]
    # Her kaynak aynı ölçüde, aynı kare hızında ve sesli bir parçaya çevrilir; parçalar sonra uç uca eklenir.
    parts = []
    for n, (_, kind, path) in enumerate(clips[:12]):
        part = work / f"part{n}.mp4"
        if kind == "image":
            ffmpeg(["-loop", "1", "-t", f"{hold:.2f}", *SAFE, "-i", str(path), "-f", "lavfi", "-t", f"{hold:.2f}", "-i", "anullsrc=r=44100:cl=stereo", "-vf", fit, "-shortest", *enc, str(part)])
        elif info[path]["audio"]:
            ffmpeg([*SAFE, "-t", str(MAX_SECONDS), "-i", str(path), "-map", "0:v:0", "-map", "0:a:0", "-vf", fit, *enc, str(part)])
        else:
            ffmpeg([*SAFE, "-t", str(MAX_SECONDS), "-i", str(path), "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-map", "0:v:0", "-map", "1:a:0", "-vf", fit, "-shortest", *enc, str(part)])
        parts.append(part)
    if len(parts) > 1:
        joined = work / "joined.mp4"
        (work / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in parts))
        ffmpeg(["-f", "concat", "-safe", "0", "-i", str(work / "list.txt"), "-c", "copy", str(joined)])
    else:
        joined = parts[0]
    total = probe(joined)["length"]
    start, end, speed, vf, af, mute, fade = 0.0, total, 1.0, [], [], False, False
    for op, a, kw in ops:
        if op == "kes" and len(a) >= 2:
            start, end = min(seconds(a[0]), max(total - 0.1, 0)), min(seconds(a[1]), total)
        elif op == "hiz" and a:
            speed = num(a[0], 1, 0.25, 4)
        elif op == "dondur":
            deg = int(num(a[0] if a else 90, 90, -360, 360)) % 360
            vf += {90: ["transpose=1"], 180: ["hflip", "vflip"], 270: ["transpose=2"]}.get(deg, [])
        elif op in ("cevir", "aynala"):
            vf.append("vflip" if a and fold(a[0]).startswith("dik") else "hflip")
        elif op in ("gri", "siyahbeyaz"):
            vf.append("hue=s=0")
        elif op == "parlaklik":
            vf.append(f"eq=brightness={num(a[0] if a else None, 1.1, 0, 3) - 1:.3f}")
        elif op == "kontrast":
            vf.append(f"eq=contrast={num(a[0] if a else None, 1.1, 0, 3):.3f}")
        elif op == "doygunluk":
            vf.append(f"eq=saturation={num(a[0] if a else None, 1.2, 0, 3):.3f}")
        elif op in ("bulanik", "bulaniklastir"):
            vf.append(f"gblur=sigma={num(a[0] if a else None, 6, 0.5, 60):.1f}")
        elif op in ("yazi", "metin") and a:
            text = work / f"text{len(vf)}.txt"
            text.write_text(" ".join(a)[:200])
            where = fold(kw.get("konum", "alt"))
            y = "h*0.06" if "ust" in where else "(h-text_h)/2" if "orta" in where else "h-text_h-h*0.06"
            vf.append(f"drawtext=fontfile={FONT}:textfile={text}:fontsize={int(num(kw.get('boyut'), h / 14, 8, 300))}:fontcolor={color(kw.get('renk'), '#ffffff')}"
                      f":borderw=3:bordercolor=black:x=(w-text_w)/2:y={y}")
        elif op in ("sessiz", "sesikapat", "sesikaldir"):
            mute = True
        elif op == "sesseviyesi" and a:
            af.append(f"volume={num(a[0], 1, 0, 8):.2f}")
        elif op == "solma":
            fade = True
    span = max(min(end - start, MAX_SECONDS * speed), 0.1)
    final = span / speed
    if speed != 1:
        vf.append(f"setpts=PTS/{speed:.4f}")
        af.insert(0, atempo(speed))
    if fade and final > 1.2:
        vf += ["fade=t=in:st=0:d=0.5", f"fade=t=out:st={final - 0.5:.2f}:d=0.5"]
        af += ["afade=t=in:st=0:d=0.5", f"afade=t=out:st={final - 0.5:.2f}:d=0.5"]
    cmd = ["-ss", f"{start:.2f}", "-t", f"{span:.2f}", "-i", str(joined)]
    if track:
        cmd += [*SAFE, "-stream_loop", "-1", "-i", str(track[2])]
        af = [x for x in af if not x.startswith("atempo")]
    cmd += ["-map", "0:v:0"] + ([] if mute and not track else ["-map", "1:a:0" if track else "0:a:0"])
    if vf:
        cmd += ["-vf", ",".join(vf)]
    if af and not (mute and not track):
        cmd += ["-af", ",".join(af)]
    cmd += ["-t", f"{min(final, MAX_SECONDS):.2f}"]
    if ext == "webm":
        cmd += ["-c:v", "libvpx-vp9", "-crf", "34", "-b:v", "0", "-deadline", "realtime", "-cpu-used", "6", "-c:a", "libopus", "-b:a", "128k"]
    else:
        cmd += enc
    ffmpeg(cmd + [str(out)])


def audio(ext, sources, ops, work, out):
    tracks = [p for _, k, p in sources if k != "image" and probe(p)["audio"]][:12]
    if not tracks:
        raise MediaError("media_no_audio")
    mix = any(op in ("karistir", "mix", "ustuste") for op, _, _ in ops)
    cmd = []
    for p in tracks:
        cmd += [*SAFE, "-t", str(MAX_SECONDS), "-i", str(p)]
    pre = "".join(f"[{i}:a:0]aresample=44100,aformat=channel_layouts=stereo[a{i}];" for i in range(len(tracks)))
    ins = "".join(f"[a{i}]" for i in range(len(tracks)))
    graph = pre + ins + (f"amix=inputs={len(tracks)}:duration=longest:normalize=0" if mix else f"concat=n={len(tracks)}:v=0:a=1")
    total = max(probe(p)["length"] for p in tracks) if mix else sum(probe(p)["length"] for p in tracks)
    start, end, speed, af, fade = 0.0, total, 1.0, [], False
    for op, a, _ in ops:
        if op == "kes" and len(a) >= 2:
            start, end = seconds(a[0]), min(seconds(a[1]), total or 1e9)
        elif op == "hiz" and a:
            speed = num(a[0], 1, 0.25, 4)
        elif op == "sesseviyesi" and a:
            af.append(f"volume={num(a[0], 1, 0, 8):.2f}")
        elif op == "normalize":
            af.append("loudnorm=I=-16:TP=-1.5:LRA=11")
        elif op == "solma":
            fade = True
    span = max(min(end - start, MAX_SECONDS * speed), 0.1)
    final = span / speed
    chain = [f"atrim=start={start:.2f}:duration={span:.2f}", "asetpts=PTS-STARTPTS"] + ([atempo(speed)] if speed != 1 else []) + af
    if fade and final > 1.2:
        chain += ["afade=t=in:st=0:d=0.5", f"afade=t=out:st={final - 0.5:.2f}:d=0.5"]
    codec = {"mp3": ["-c:a", "libmp3lame", "-b:a", "192k"], "wav": ["-c:a", "pcm_s16le"], "ogg": ["-c:a", "libopus", "-b:a", "128k"], "m4a": ["-c:a", "aac", "-b:a", "192k"]}[ext]
    ffmpeg(cmd + ["-filter_complex", graph + "[m];[m]" + ",".join(chain) + "[o]", "-map", "[o]", "-vn", "-t", str(MAX_SECONDS), *codec, str(out)])


def build(ext, body, sources, work: Path, out: Path):
    """sources: [(ad, tür, yol)], tür: image | video | audio. Sonucu out'a yazar."""
    _, ops = parse(body)
    if not sources:
        raise MediaError("media_source")
    with slots:
        try:
            if ext in IMAGE_OUT:
                image(ext, sources, ops, work, out)
            elif ext == "gif":
                gif(sources, ops, work, out)
            elif ext in VIDEO_OUT:
                video(ext, sources, ops, work, out)
            else:
                audio(ext, sources, ops, work, out)
        except MediaError:
            raise
        except subprocess.TimeoutExpired:
            raise MediaError("media_slow")
        except Exception as e:
            raise MediaError("media_build") from e
    if not out.exists() or not out.stat().st_size:
        raise MediaError("media_build")
