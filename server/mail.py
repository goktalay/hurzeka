"""Üyelere giden maillerin metinleri. Gönderimi ayrı çalışan mailer.py yapar."""
from html import escape

from .config import cfg

# Doğrulama ve sıfırlama mailine ad yazılmaz: başkasının adresiyle kayıt açıp ona istenen metni göndertmek mümkün olurdu.
TEXTS = {
    "verify": {
        "tr": ("E-posta adresini doğrula", "Hürzeka'ya üyelik başvurusu için bu adres kullanıldı. Başvurunu tamamlamak için adresini doğrula. Bağlantı 48 saat geçerlidir.", "E-postamı doğrula", "Başvuruyu sen yapmadıysan bu maili yok say."),
        "en": ("Verify your email address", "This address was used to request a Hürzeka account. Verify it to complete the request. The link is valid for 48 hours.", "Verify my email", "If you didn't make this request, ignore this email."),
    },
    "reset": {
        "tr": ("Parolanı yenile", "Hürzeka hesabın için parola yenileme istendi. Bağlantı 1 saat geçerlidir ve bir kez kullanılabilir.", "Yeni parola belirle", "Bunu sen istemediysen bir şey yapmana gerek yok, parolan değişmez."),
        "en": ("Reset your password", "A password reset was requested for your Hürzeka account. The link is valid for 1 hour and works once.", "Choose a new password", "If you didn't ask for this, you don't need to do anything. Your password stays the same."),
    },
    "approved": {
        "tr": ("Hesabın açıldı", "Hürzeka üyeliğin onaylandı. E-postan ve parolanla giriş yapabilirsin.", "Giriş yap", ""),
        "en": ("Your account is open", "Your Hürzeka membership was approved. You can log in with your email and password.", "Log in", ""),
    },
    "applied": {
        "tr": ("Yeni üyelik başvurusu", "{name} e-postasını doğruladı ve onayını bekliyor.", "Yönetim panelini aç", "Bu maili yönetici olduğun için aldın."),
        "en": ("New membership request", "{name} verified their email and is waiting for your approval.", "Open the admin panel", "You received this because you are an admin."),
    },
}
# Anahtar # işaretinden sonra gelir; tarayıcı bu bölümü sunucuya ve ara ağlara göndermez.
PATHS = {"verify": "/dogrula#", "reset": "/parola-yenile#", "approved": "/giris", "applied": "/yonetim"}


def render(kind: str, lang: str, token: str = "", name: str = ""):
    title, body, button, note = TEXTS[kind]["en" if lang == "en" else "tr"]
    body, url = body.replace("{name}", " ".join(name.split())), cfg.site + PATHS[kind] + token
    text = "\n\n".join(x for x in (body, f"{button}:\n{url}", note, "Hürzeka\n" + cfg.site) if x)
    html = f"""<!doctype html><html lang="{lang}"><meta charset="utf-8"><meta name="color-scheme" content="light dark"><body style="margin:0;padding:32px 16px;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:16px;line-height:1.5">
<div style="max-width:480px;margin:0 auto"><p style="font-size:20px;font-weight:700;margin:0 0 28px">Hürzeka</p>
<h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">{escape(title)}</h1><p style="margin:0 0 24px">{escape(body)}</p>
<p style="margin:0 0 24px"><a href="{escape(url)}" style="display:inline-block;background:#ff5a2b;color:#14100e;text-decoration:none;font-weight:600;padding:13px 22px;border-radius:10px">{escape(button)}</a></p>
{f'<p style="margin:0 0 24px;font-size:14px;opacity:.75">{escape(note)}</p>' if note else ''}<p style="margin:0;font-size:13px;opacity:.75;word-break:break-all">{escape(url)}</p></div></body></html>"""
    return title, text, html
