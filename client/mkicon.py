#!/usr/bin/env python3
"""hurzeka.ico dosyasını Windows programının içine gömülecek kaynak dosyasına çevirir (rsrc_windows_amd64.syso).
Go bağlayıcısı bu dosyayı kendiliğinden ekler; böylece program dosyasının simgesi Gezgin'de, kısayolda ve görev çubuğunda görünür.
Simge değişince yeniden çalıştır: python3 mkicon.py"""
import struct

ico = open("hurzeka.ico", "rb").read()
_, _, count = struct.unpack("<HHH", ico[:6])
images, group = [], struct.pack("<HHH", 0, 1, count)
for i in range(count):
    head = ico[6 + 16 * i:22 + 16 * i]
    size, offset = struct.unpack("<II", head[8:])
    images.append(ico[offset:offset + size])
    group += head[:12] + struct.pack("<H", i + 1)  # dosya konumu yerine kaynak numarası

# Kaynak ağacı: tür -> numara -> dil -> veri. Türler: 3 simge görüntüsü, 14 simge grubu.
items = [(3, i + 1, img) for i, img in enumerate(images)] + [(14, 1, group)]
types = sorted({t for t, _, _ in items})
directory = lambda n: struct.pack("<IIHHHH", 0, 0, 0, 0, 0, n)
SUB = 0x80000000
root_size = 16 + 8 * len(types)
type_off, pos = {}, root_size
for t in types:
    type_off[t] = pos
    pos += 16 + 8 * sum(1 for x in items if x[0] == t)
lang_off = {}
for t, i, _ in items:
    lang_off[t, i] = pos
    pos += 16 + 8
entry_off = {}
for t, i, _ in items:
    entry_off[t, i] = pos
    pos += 16
data_off, blob = {}, b""
for t, i, data in items:
    data_off[t, i] = pos + len(blob)
    blob += data + b"\0" * (-len(data) % 8)

out = directory(len(types)) + b"".join(struct.pack("<II", t, SUB | type_off[t]) for t in types)
for t in types:
    own = [x for x in items if x[0] == t]
    out += directory(len(own)) + b"".join(struct.pack("<II", i, SUB | lang_off[t, i]) for _, i, _ in own)
for t, i, _ in items:
    out += directory(1) + struct.pack("<II", 0x409, entry_off[t, i])
relocs = []
for t, i, data in items:
    relocs.append(len(out))  # veri adresi yükleme adresine göre düzeltilir
    out += struct.pack("<IIII", data_off[t, i], len(data), 0, 0)
out += blob
assert len(out) == pos + len(blob)

# Tek bölümlü COFF nesne dosyası
raw_at = 20 + 40
reloc_at = raw_at + len(out)
sym_at = reloc_at + 10 * len(relocs)
coff = struct.pack("<HHIIIHH", 0x8664, 1, 0, sym_at, 1, 0, 0)
coff += b".rsrc\0\0\0" + struct.pack("<IIIIIIHHI", 0, 0, len(out), raw_at, reloc_at, 0, len(relocs), 0, 0x40000040)
coff += out
coff += b"".join(struct.pack("<IIH", at, 0, 3) for at in relocs)  # IMAGE_REL_AMD64_ADDR32NB
coff += b".rsrc\0\0\0" + struct.pack("<IhHBB", 0, 1, 0, 3, 0)
coff += struct.pack("<I", 4)  # boş dizgi tablosu
open("rsrc_windows_amd64.syso", "wb").write(coff)
print("rsrc_windows_amd64.syso", len(coff), "bayt,", count, "görüntü")
