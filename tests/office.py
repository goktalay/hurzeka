"""Dosya üretimi testi: .venv/bin/python tests/office.py [ÇIKTI_KLASÖRÜ]"""
import io, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent))
import docx, openpyxl, pptx
from server import office
D = """# Yıllık Değerlendirme Raporu
Giriş paragrafı, **kalın** ve *italik* metinle. Şğüöçı İ.

## Bulgular
1. Birinci bulgu
2. İkinci bulgu
   - Alt madde

Ara metin.

1. Yeni liste birden başlar

| Ürün | Adet |
|---|---|
| Çay | 12 |
| Kahve | 8 |

> Alıntı satırı
"""
P = "# Temiz Enerji\nTürkiye için yol haritası\n\n## Neden şimdi?\n- Maliyetler **hızla** düşüyor\n- Şebeke esnekliği artıyor\n  - Depolama ucuzluyor\nNot: Burada dur.\n\n## Karşılaştırma\n\n| Kaynak | Pay |\n|---|---|\n| Güneş | %12 |\n| Rüzgâr | %11 |\n\n## Uzun slayt\n" + "\n".join(f"- Madde {i} " + "uzun açıklama " * 9 for i in range(14))
X = "## Bütçe\n\n| Kalem | Adet | Fiyat | Tutar |\n|---|---|---|---|\n| Kalem A | 3 | 1250.50 | =B2*C2 |\n| Kalem B | 007 | 20 | =B3*C3 |\n| Kötü | 1 | 1 | =WEBSERVICE(\"http://x\") |\n| Toplam | | | =SUM(D2:D3) |\n"
found = office.find(f"Hazır.\n\n:::dosya rapor son.docx\n{D}\n:::\n\nve\n\n:::dosya s.pptx\n{P}\n:::\n\n:::dosya yarim.pdf\n# x")
assert [f[:2] for f in found] == [("rapor son.docx", "docx"), ("s.pptx", "pptx")]
out = {"docx": office.build("docx", D), "pptx": office.build("pptx", P), "xlsx": office.build("xlsx", X), "pdf": office.build("pdf", D)}
d = docx.Document(io.BytesIO(out["docx"])); assert d.paragraphs[0].text == "Yıllık Değerlendirme Raporu" and d.tables[0].cell(1, 0).text == "Çay"
p = pptx.Presentation(io.BytesIO(out["pptx"])); assert len(p.slides) > 4 and p.slides[1].notes_slide.notes_text_frame.text == "Burada dur."
w = openpyxl.load_workbook(io.BytesIO(out["xlsx"]))["Bütçe"]
assert w["C2"].value == 1250.5 and w["D2"].value == "=B2*C2" and w["B3"].value == "007" and w["D4"].data_type == "s", (w["D4"].value, w["D4"].data_type)
assert out["pdf"][:4] == b"%PDF"
for e in ("docx", "pptx", "xlsx", "pdf"): office.build(e, "düz metin"); office.build(e, "")
if len(sys.argv) > 1:
    for k, v in out.items(): Path(sys.argv[1], "ornek." + k).write_bytes(v)
print("GEÇTİ dosya üretimi")
