"""Mail gönderim servisi: `mails` kuyruğunu Google SMTP geçişine iletir. Gönderilen satır hemen silinir.
Web servisi internete kapalı kaldığı için ayrı kullanıcıyla çalışır ve veritabanında yalnızca bu tabloyu görür."""
import asyncio
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid

import asyncpg

from .config import cfg

logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("mailer")


def deliver(rows):
    """Her satır için None (gitti), 'drop' (adres yok) ya da 'retry' döndürür."""
    out = {}
    with smtplib.SMTP(cfg.smtp_host, 587, local_hostname="hurzeka.com", timeout=30) as s:
        s.starttls(context=ssl.create_default_context())
        for r in rows:
            m = EmailMessage()
            m["From"], m["To"], m["Subject"] = formataddr(("Hürzeka", cfg.mail_from)), r["rcpt"], r["subject"]
            m["Date"], m["Message-ID"], m["Auto-Submitted"] = formatdate(), make_msgid(domain="hurzeka.com"), "auto-generated"
            m.set_content(r["body"])
            m.add_alternative(r["html"], subtype="html")
            try:
                s.send_message(m)
                out[r["id"]] = None
            except smtplib.SMTPServerDisconnected:
                break  # kalanlar sonraki turda
            except (smtplib.SMTPException, ValueError) as e:
                code, msg = next(iter(e.recipients.values())) if isinstance(e, smtplib.SMTPRecipientsRefused) else \
                    (getattr(e, "smtp_code", 0), getattr(e, "smtp_error", b""))
                gone = isinstance(e, ValueError) or (code >= 500 and msg.startswith((b"5.1.", b"-5.1.")))
                out[r["id"]] = "drop" if gone else "retry"
                log.warning("mail %s: %s %s %s", r["id"], type(e).__name__, code, msg[:9].decode("ascii", "replace"))
    return out


async def main():
    db = await asyncpg.create_pool(cfg.database_url, min_size=1, max_size=2)
    while True:
        try:
            # example.com testlere ayrılmıştır, gerçek gönderim yapılmaz.
            rows = await db.fetch("SELECT * FROM mails WHERE next_try<=now() AND rcpt NOT LIKE '%@example.com' ORDER BY id LIMIT 20")
            if rows:
                ids = [r["id"] for r in rows]
                # Önce ertele: bağlantı kurulamazsa da bekleme süresi uzar.
                await db.execute("UPDATE mails SET tries=tries+1, next_try=now()+least(power(2,tries),60)*interval '1 minute' WHERE id=ANY($1)", ids)
                result = await asyncio.to_thread(deliver, rows)
                done = [i for i, v in result.items() if v != "retry"]
                await db.execute("DELETE FROM mails WHERE id=ANY($1)", done)
                log.info("gönderilen %d, kalan %d", sum(v is None for v in result.values()), len(ids) - len(done))
        except Exception as e:
            log.error("mailer: %s", type(e).__name__)
            await asyncio.sleep(15)
        await asyncio.sleep(2)


if __name__ == "__main__":
    asyncio.run(main())
