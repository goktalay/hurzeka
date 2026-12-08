"""Modelin yazdığı Markdown'dan Word, PowerPoint, Excel ve PDF üretir. Model kodu çalıştırılmaz."""
import io
import re
import subprocess
import tempfile
from pathlib import Path

from markdown_it import MarkdownIt

# Yanıttaki dosya bloğu:  :::dosya rapor.docx\n ... \n:::
TEXT = ("txt|md|csv|tsv|json|xml|html|htm|css|scss|js|mjs|ts|tsx|jsx|vue|svelte|py|java|kt|swift|c|h|cpp|hpp|cs|go|rs|php|rb|pl|lua|r|sql|sh|bat|ps1|yaml|yml|toml|ini|cfg|conf|env|"
        "properties|gradle|log|tex|svg|srt|vtt|ino|scad|gcode")
BLOCK = re.compile(rf"^:::dosya[ \t]+([^\n]+?\.(docx|pptx|xlsx|pdf|{TEXT}))[ \t]*\n(.*?)\n:::[ \t]*$", re.M | re.S | re.I)
MIME = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
}
PROMPT = """Kullanıcı Word, PowerPoint, Excel veya PDF dosyası isterse dosyayı şu blokla oluştur; sistem bunu gerçek dosyaya çevirir:
:::dosya dosya-adi.docx
(içerik, Markdown)
:::
Uzantı docx, pptx, xlsx veya pdf olabilir. Bloğu kod çitine alma, içinde HTML veya ":::" kullanma. Dosya oluşturamadığını söyleme.
- docx/pdf: "# " belge başlığı, "## " bölümler, paragraflar, listeler ve tablolar.
- pptx: ilk slayt "# Sunum başlığı" ve altında tek satır alt başlık. Sonraki her slayt "## Slayt başlığı" ile başlar; altında en çok 6 kısa madde ya da bir tablo. Konuşmacı notu için "Not: ..." satırı.
- xlsx: her sayfa için "## Sayfa adı" ve altında bir Markdown tablosu. Sayıları birimsiz ve binlik ayırıcısız, ondalığı noktayla yaz (1250.50). Hesaplanan hücrelere İngilizce işlev adlı formül yaz (=SUM(B2:B9)); başlık satırı 1. satırdır.
- txt, csv, json, html, css, js, py gibi metin ve kod dosyaları: dosyanın içeriğini olduğu gibi yaz, Markdown ve kod çiti ekleme. Kullanıcı dosya istemedikçe kodu normal kod bloğunda göster.
- Kullanıcı yüklediği arşivdeki (zip, rar...) dosyaları değiştirmeni isterse her değişen dosya için ayrı blok yaz ve ad olarak arşivdeki yolu aynen kullan (proje/ana.py). Değişmeyenleri yazma; sistem hepsini yeni bir zip olarak sunar.
Dosya istenmediyse bu bloğu kullanma. Düzeltme istenirse dosyanın tamamını yeniden yaz. Blok dışında yalnızca bir iki cümlelik açıklama yap."""
md = MarkdownIt("commonmark").enable(["table", "strikethrough"])
ILLEGAL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]")


def find(content: str):
    return [(m[1].strip(), m[2].lower(), m[3]) for m in BLOCK.finditer(content)]


def runs(inline):
    """Satır içi belirteci (metin, kalın, italik, kod) parçalarına ayırır."""
    b = i = 0
    for t in inline.children or []:
        if t.type == "strong_open": b += 1
        elif t.type == "strong_close": b -= 1
        elif t.type == "em_open": i += 1
        elif t.type == "em_close": i -= 1
        elif t.type in ("softbreak", "hardbreak"): yield ("\n" if t.type == "hardbreak" else " "), b > 0, i > 0, False
        elif t.content: yield t.content, b > 0, i > 0, t.type == "code_inline"


def text_of(inline):
    return "".join(r[0] for r in runs(inline)).strip()


def blocks(src):
    """Markdown'ı düz blok listesine çevirir: (tür, ayrıntı, satır içi belirteç | tablo satırları)."""
    out, lists, quote, rows, i = [], [], 0, None, 0
    toks = md.parse(ILLEGAL.sub("", src))
    first_in_item = False
    while i < len(toks):
        t = toks[i]
        if t.type in ("bullet_list_open", "ordered_list_open"): lists.append("number" if t.type[0] == "o" else "bullet")
        elif t.type in ("bullet_list_close", "ordered_list_close"): lists.pop()
        elif t.type == "list_item_open": first_in_item = True
        elif t.type == "blockquote_open": quote += 1
        elif t.type == "blockquote_close": quote -= 1
        elif t.type == "heading_open":
            out.append(("heading", int(t.tag[1]), toks[i + 1])); i += 2
        elif t.type == "paragraph_open":
            if lists: out.append((lists[-1] if first_in_item else "continue", len(lists), toks[i + 1])); first_in_item = False
            else: out.append(("quote" if quote else "para", 0, toks[i + 1]))
            i += 2
        elif t.type in ("fence", "code_block"): out.append(("code", 0, t.content.rstrip()))
        elif t.type == "table_open": rows = []
        elif t.type == "tr_open": rows.append([])
        elif t.type in ("th_open", "td_open"): rows[-1].append(toks[i + 1]); i += 2
        elif t.type == "table_close": out.append(("table", 0, rows)); rows = None
        i += 1
    return out


# --- Word -----------------------------------------------------------------

def docx(src):
    import docx as d
    from docx.enum.text import WD_BREAK
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Cm, Pt, RGBColor
    doc = d.Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.3)
    sec.top_margin = sec.bottom_margin = Cm(2.2)
    ink = RGBColor(0x1B, 0x3A, 0x2D)
    for name, size in (("Normal", 11), ("Title", 24), ("Heading 1", 16), ("Heading 2", 13), ("Heading 3", 11.5)):
        st = doc.styles[name]
        st.font.name, st.font.size = "Calibri", Pt(size)
        fonts = st.element.get_or_add_rPr().get_or_add_rFonts()
        for k in list(fonts.attrib):
            if "Theme" in k: del fonts.attrib[k]
        for k in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"): fonts.set(qn(k), "Calibri")
        if name != "Normal": st.font.color.rgb, st.font.bold = ink, True
    lang = OxmlElement("w:lang"); lang.set(qn("w:val"), "tr-TR"); doc.styles["Normal"].element.get_or_add_rPr().append(lang)
    doc.styles["Normal"].paragraph_format.space_after = Pt(7)

    def fill(p, inline, bold=False):
        for s, b, i, c in runs(inline):
            r = p.add_run()
            for n, part in enumerate(s.split("\n")):
                if n: r.add_break(WD_BREAK.LINE)
                r.add_text(part)
            r.bold, r.italic = (b or bold) or None, i or None
            if c: r.font.name = "Consolas"

    titled, num = False, None
    for kind, level, x in blocks(src):
        if kind != "number" and kind != "continue" and level == 0: num = None
        if kind == "heading":
            num = None
            if level == 1 and not titled:
                p = doc.add_paragraph(style="Title"); titled = True
                doc.core_properties.title = text_of(x)[:250]
            else: p = doc.add_paragraph(style=f"Heading {min(max(level - 1, 1), 3)}")
            fill(p, x)
        elif kind in ("bullet", "number"):
            style = "List Bullet" if kind == "bullet" else "List Number"
            p = doc.add_paragraph(style=style + (f" {min(level, 3)}" if level > 1 else ""))
            p.paragraph_format.space_after = Pt(3)
            if kind == "number" and level == 1:
                if num is None:  # her yeni liste 1'den başlar
                    np = doc.part.numbering_part.element
                    base = doc.styles["List Number"].element.pPr.numPr.numId.val
                    n = np.add_num(np.num_having_numId(base).abstractNumId.val)
                    n.add_lvlOverride(0).add_startOverride(1); num = n.numId
                pr = p._p.get_or_add_pPr().get_or_add_numPr()
                pr.get_or_add_ilvl().val, pr.get_or_add_numId().val = 0, num
            fill(p, x)
        elif kind == "continue":
            p = doc.add_paragraph(); p.paragraph_format.left_indent = Cm(0.63 * level); fill(p, x)
        elif kind == "quote": fill(doc.add_paragraph(style="Quote"), x)
        elif kind == "code":
            p = doc.add_paragraph(); r = p.add_run(x); r.font.name, r.font.size = "Consolas", Pt(9.5)
        elif kind == "table" and x:
            t = doc.add_table(rows=0, cols=max(map(len, x))); t.style = "Table Grid"
            t.style.font.name = "Calibri"
            for n, row in enumerate(x):
                cells = t.add_row().cells
                for c, inline in zip(cells, row):
                    c.paragraphs[0].paragraph_format.space_after = Pt(2); fill(c.paragraphs[0], inline, n == 0)
            h = OxmlElement("w:tblHeader"); t.rows[0]._tr.get_or_add_trPr().append(h)
            doc.add_paragraph().paragraph_format.space_after = Pt(4)
        else:
            if kind == "para": fill(doc.add_paragraph(), x)
    b = io.BytesIO(); doc.save(b)
    return b.getvalue()


# --- PowerPoint -----------------------------------------------------------

def pptx(src):
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR
    from pptx.util import Inches, Pt
    dark, ink, accent, pale = (RGBColor.from_string(c) for c in ("12231B", "1B2A22", "D9481F", "EDF2EE"))
    prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)

    def place(s, x, y, w, h): s.left, s.top, s.width, s.height = map(Inches, (x, y, w, h))

    def write(tf, items, size, color):
        tf.word_wrap = True
        for n, (level, inline) in enumerate(items):
            p = tf.paragraphs[0] if n == 0 else tf.add_paragraph()
            p.level = level; p.space_after = Pt(size * 0.45)
            for s, b, i, c in runs(inline) if not isinstance(inline, str) else [(inline, False, False, False)]:
                r = p.add_run(); r.text = s.replace("\n", " "); f = r.font
                f.size, f.name, f.color.rgb = Pt(size - 2 * level), "Consolas" if c else "Calibri", color
                if b: f.bold = True
                if i: f.italic = True

    # Boş satır bırakılmazsa Markdown notu son maddeye ekler.
    src = re.sub(r"\n[ \t]*(?=(?:\*\*)?(?:Not|Note|Konuşmacı notu)(?:\*\*)?\s*:)", "\n\n", src, flags=re.I)
    slides, cur = [], None
    for kind, level, x in blocks(src):
        if kind == "heading" and level <= 2:
            cur = {"title": x, "cover": level == 1 and not slides, "section": level == 1 and bool(slides), "items": [], "tables": [], "notes": []}; slides.append(cur); continue
        if cur is None: cur = {"title": "", "cover": False, "section": False, "items": [], "tables": [], "notes": []}; slides.append(cur)
        if kind == "table": x and cur["tables"].append(x)
        elif kind == "code": cur["items"] += [(0, l) for l in x.splitlines()]
        elif kind in ("para", "continue", "quote") and re.match(r"(Not|Note|Konuşmacı notu)\s*:", text_of(x), re.I): cur["notes"].append(text_of(x).split(":", 1)[1].strip())
        else: cur["items"].append((min(max(level - 1, 0), 2) if kind != "heading" else 0, x))

    def note(sl, s):
        if s["notes"]: sl.notes_slide.notes_text_frame.text = "\n".join(s["notes"])

    for s in slides:
        if s["cover"] or (s["section"] and not s["items"] and not s["tables"]):
            sl = prs.slides.add_slide(prs.slide_layouts[0]); sl.background.fill.solid(); sl.background.fill.fore_color.rgb = dark
            t, sub = sl.shapes.title, sl.placeholders[1]
            place(t, 0.9, 1.7, 11.5, 2.5); place(sub, 0.9, 4.4, 11.5, 1.6)
            write(t.text_frame, [(0, s["title"])], 46 if len(text_of(s["title"])) < 60 else 34, RGBColor(255, 255, 255)); t.text_frame.paragraphs[0].runs and setattr(t.text_frame.paragraphs[0].runs[0].font, "bold", True)
            t.text_frame.vertical_anchor = MSO_ANCHOR.BOTTOM
            from pptx.enum.text import PP_ALIGN
            if s["items"]: write(sub.text_frame, s["items"][:4], 22, pale)
            else: sub._element.getparent().remove(sub._element)
            for sh in (t, sub):
                if sh._element.getparent() is not None:
                    for p in sh.text_frame.paragraphs: p.alignment = PP_ALIGN.LEFT
            note(sl, s); continue
        # Sığmayan içerik devam slaytına geçer.
        pages, page, size = [], [], 0
        for it in s["items"]:
            n = 1 + len(it[1] if isinstance(it[1], str) else text_of(it[1])) // 85
            if page and size + n > 11: pages.append(("text", page)); page, size = [], 0
            page.append(it); size += n
        if page: pages.append(("text", page))
        for tb in s["tables"]:
            for k in range(0, max(len(tb) - 1, 1), 10): pages.append(("table", [tb[0], *tb[1 + k:11 + k]]))
        if len(pages) == 2 and pages[0][0] == "text" and pages[1][0] == "table" and len(pages[0][1]) <= 2 and len(pages[1][1]) <= 7: pages = [("both", pages)]
        for pn, (kind, body) in enumerate(pages or [("text", [])]):
            sl = prs.slides.add_slide(prs.slide_layouts[1 if kind != "table" else 5]); t = sl.shapes.title; place(t, 0.9, 0.5, 11.5, 1.1)
            write(t.text_frame, [(0, s["title"])], 32 if len(text_of(s["title"]) if s["title"] else "") < 55 else 25, dark)
            for p in t.text_frame.paragraphs:
                from pptx.enum.text import PP_ALIGN
                p.alignment = PP_ALIGN.LEFT
                for r in p.runs: r.font.bold = True
            t.text_frame.vertical_anchor = MSO_ANCHOR.MIDDLE
            items = body if kind == "text" else body[0][1] if kind == "both" else []
            table = body if kind == "table" else body[1][1] if kind == "both" else None
            if kind != "table":
                bx = sl.placeholders[1]; place(bx, 0.9, 1.8, 11.5, 1.5 if kind == "both" else 5)
                chars = sum(len(i[1] if isinstance(i[1], str) else text_of(i[1])) for i in items)
                if items: write(bx.text_frame, items, 24 if chars < 330 and len(items) <= 6 else 19, ink)
                else: bx._element.getparent().remove(bx._element)
            if table:
                cols = max(map(len, table)); top = 3.4 if kind == "both" else 1.8
                g = sl.shapes.add_table(len(table), cols, Inches(0.9), Inches(top), Inches(11.5), Inches(0.45 * len(table))).table
                for r, row in enumerate(table):
                    for c in range(cols):
                        cell = g.cell(r, c); cell.fill.solid(); cell.fill.fore_color.rgb = dark if r == 0 else (pale if r % 2 else RGBColor(255, 255, 255))
                        if c < len(row): write(cell.text_frame, [(0, row[c])], 15, RGBColor(255, 255, 255) if r == 0 else ink); cell.text_frame.paragraphs[0].space_after = Pt(0)
            if pn == 0: note(sl, s)
    if not slides: prs.slides.add_slide(prs.slide_layouts[6])
    b = io.BytesIO(); prs.save(b)
    return b.getvalue()


# --- Excel ----------------------------------------------------------------

# Dışarıya bağlanan ya da başka dosyaya başvuran formüller metin olarak yazılır.
UNSAFE = re.compile(r"WEBSERVICE|HYPERLINK|FILTERXML|IMPORT|RTD|DDE|CALL|REGISTER|EXEC|IMAGE|\[|\||://|\\\\", re.I)


def xlsx(src):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    wb = Workbook(); wb.remove(wb.active); name, used, notes = None, set(), []

    def sheet(title):
        base = re.sub(r"[\[\]:*?/\\']", " ", title or f"Sayfa{len(used) + 1}").strip()[:28] or "Sayfa"
        t, n = base, 2
        while t.lower() in used: t = f"{base[:25]} {n}"; n += 1
        used.add(t.lower()); return wb.create_sheet(t)

    for kind, _, x in blocks(src):
        if kind == "heading": name = text_of(x)
        elif kind == "table" and x:
            ws = sheet(name); name = None
            for r, row in enumerate(x, 1):
                for c, inline in enumerate(row, 1):
                    v = text_of(inline); cell = ws.cell(r, c)
                    if r > 1 and re.fullmatch(r"-?(0|[1-9]\d{0,14})(\.\d+)?", v):
                        cell.value = float(v) if "." in v else int(v); cell.number_format = "#,##0.00" if "." in v else "#,##0" if abs(int(v)) >= 10000 else "0"
                    elif r > 1 and re.fullmatch(r"-?\d+(\.\d+)?%", v): cell.value = float(v[:-1]) / 100; cell.number_format = "0.0%"
                    elif r > 1 and v.startswith("=") and not UNSAFE.search(v): cell.value = v; cell.number_format = "#,##0.00"
                    else:
                        cell.value = v; cell.data_type = "s"; cell.alignment = Alignment(wrap_text=len(v) > 50, vertical="top")
            for c in range(1, max(map(len, x)) + 1):
                ws.column_dimensions[get_column_letter(c)].width = min(max([len(text_of(r[c - 1])) if not text_of(r[c - 1]).startswith("=") else 12 for r in x if len(r) >= c]) + 3, 55)
                h = ws.cell(1, c); h.font, h.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1B3A2D")
            ws.freeze_panes = "A2"; ws.auto_filter.ref = ws.dimensions
        elif not isinstance(x, (str, list)): notes.append(text_of(x))
    if notes or not used:
        ws = sheet("Notlar"); ws.column_dimensions["A"].width = 100
        for r, n in enumerate(notes or [src[:30000]], 1): c = ws.cell(r, 1, n); c.data_type = "s"; c.alignment = Alignment(wrap_text=True)
    b = io.BytesIO(); wb.save(b)
    return b.getvalue()


def soffice(data, ext, to):
    with tempfile.TemporaryDirectory() as t:
        Path(t, "a." + ext).write_bytes(data)
        subprocess.run(["soffice", f"-env:UserInstallation=file://{t}/lo", "--headless", "--convert-to", to, "--outdir", t, f"{t}/a.{ext}"],
                       check=True, timeout=60, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return Path(t, "a." + to).read_bytes()


def build(ext, src):
    if ext not in MIME:
        return (src + "\n").encode()
    if ext == "pdf": return soffice(docx(src), "docx", "pdf")
    return {"docx": docx, "pptx": pptx, "xlsx": xlsx}[ext](src)
