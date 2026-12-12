"""Code uçlarının duman testi: çalışan bir sunucuya karşı koşar, model çağırmaz.

Kullanım: HZ_URL=http://localhost:8010 HZ_SESSION=<hz_session çerezi> [HZ_CODE_TOKEN=hzc_...] python3 tests/code_tools.py
Test sunucusunda çalıştır; canlıda çalıştırma (hafızayı ve sohbetleri değiştirir, sonra eski hâline getirir)."""
import json
import os
import sys
import urllib.error
import urllib.request

URL, COOKIE, TOKEN = os.environ.get("HZ_URL", "http://localhost:8010"), os.environ["HZ_SESSION"], os.environ.get("HZ_CODE_TOKEN", "")
fails = []


def call(path, body=None, method=None, program=False):
    head = {"Content-Type": "application/json"}
    if program:
        head["Authorization"] = "Bearer " + TOKEN
    else:
        head |= {"Cookie": "hz_session=" + COOKIE, "Origin": URL}
    r = urllib.request.Request(URL + "/api" + path, data=None if body is None else json.dumps(body).encode(), headers=head, method=method or ("GET" if body is None else "POST"))
    try:
        with urllib.request.urlopen(r, timeout=40) as x:
            return x.status, json.loads(x.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, {}


def check(name, ok):
    print(("ok   " if ok else "FAIL ") + name)
    if not ok:
        fails.append(name)


# Hafıza: oku, yaz, geri koy
st, was = call("/code/memory")
check("hafıza okunur", st == 200 and "text" in was)
check("hafıza yazılır", call("/code/memory", {"text": "- deneme notu"}, "PUT")[0] == 200 and call("/code/memory")[1]["text"] == "- deneme notu")
check("hafıza sınırı aşılınca reddedilir", call("/code/memory", {"text": "x" * 7000}, "PUT")[0] == 422)
call("/code/memory", {"text": was.get("text", "")}, "PUT")

# Sohbet: yeniden adlandır, okunmadı, arşiv, dallandır, sil
st, convs = call("/conversations")
check("sohbet listesi okunmadı ve arşiv alanlarını verir", st == 200 and (not convs or {"unread", "archived"} <= convs[0].keys()))
if convs:
    c = convs[0]
    st, new = call(f"/conversations/{c['id']}/fork", {})
    check("dallandırma yeni sohbet açar", st == 200 and new.get("id") not in (None, c["id"]))
    if st == 200:
        nid = new["id"]
        check("yeniden adlandırma", call(f"/conversations/{nid}/title", {"title": "duman testi"})[1].get("title") == "duman testi")
        check("boş ad reddedilir", call(f"/conversations/{nid}/title", {"title": "  "})[0] == 422)
        call(f"/conversations/{nid}/place", {"pinned": False, "group": "", "unread": True, "archived": True})
        row = next(x for x in call("/conversations")[1] if x["id"] == nid)
        check("okunmadı ve arşiv kaydedilir", row["unread"] and row["archived"])
        call(f"/conversations/{nid}/seen", {})
        check("görüldü okunmadıyı kaldırır", not next(x for x in call("/conversations")[1] if x["id"] == nid)["unread"])
        check("dal silinir", call(f"/conversations/{nid}", method="DELETE")[0] == 200)

# Zamanlanmış işler ve program uçları
check("zamanlanmış iş listesi", call("/code/schedules")[0] == 200)
check("geçersiz saat reddedilir", call("/code/schedules", {"sid": "yok", "at": "25:00", "text": "x"})[0] == 422)
check("program uçları çerezle açılmaz", call("/code/tool/search", {"query": "x"})[0] in (401, 403))
if TOKEN:
    check("program hafızaya not ekler", call("/code/tool/memory", {"action": "save", "text": "duman testi notu"}, program=True)[0] == 200)
    check("program notu siler", call("/code/tool/memory", {"action": "delete", "text": "duman testi notu"}, program=True)[1].get("changed") == 1)
    check("özel adres okunmaz", call("/code/tool/read", {"url": "http://127.0.0.1:8000/"}, program=True)[0] != 200)
    check("görselli mesaj biçimi denetlenir", call("/code/chat", {"messages": [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "http://kotu/x.png"}}]}]}, program=True)[0] == 400)
print("\n%d hata" % len(fails))
sys.exit(1 if fails else 0)
