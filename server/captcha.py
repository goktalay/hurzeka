"""Kendi sunucumuzda çalışan captcha: tarayıcı küçük bir hesap bulmacası çözer, üçüncü tarafa veri gitmez."""
import hashlib
import hmac
import secrets
import time

KEY = secrets.token_bytes(32)  # tek süreç; yeniden başlatınca açık bulmacalar geçersizleşir
MAX = 120_000
TTL = 600
used: dict[str, float] = {}


def sign(salt, challenge):
    return hmac.new(KEY, f"{salt}|{challenge}".encode(), hashlib.sha256).hexdigest()


def new():
    salt = f"{int(time.time()) + TTL}.{secrets.token_hex(12)}."
    challenge = hashlib.sha256(f"{salt}{secrets.randbelow(MAX)}".encode()).hexdigest()
    return {"salt": salt, "challenge": challenge, "max": MAX, "sig": sign(salt, challenge)}


def valid(salt: str, n: int, sig: str) -> bool:
    challenge = hashlib.sha256(f"{salt}{n}".encode()).hexdigest()
    if not hmac.compare_digest(sign(salt, challenge).encode(), sig.encode()):
        return False
    now = time.time()
    for k in [k for k, t in used.items() if t < now]:
        del used[k]
    if float(salt.split(".")[0]) < now or salt in used:
        return False
    used[salt] = now + TTL
    return True
