"""İnternet araması servisi. İnternete yalnızca bu süreç çıkar; veritabanına ve yüklenen dosyalara erişemez.

POST /search {q, lang} -> [{title, url, text}]     POST /read {url} -> {title, text}
Arama kendi SearXNG servisimizle (hurzeka-searxng) yapılır. /etc/hurzeka-search.env içinde BRAVE_KEY varsa onun yerine Brave Search API kullanılır.
"""
import asyncio
import html
import ipaddress
import os
import re
import socket
from urllib.parse import urljoin, urlsplit

import httpcore
import httpx
from bs4 import BeautifulSoup
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

KEY = os.environ.get("BRAVE_KEY", "").strip()
API = os.environ.get("SEARCH_API", "https://api.search.brave.com/res/v1/web/search")
SEARXNG = os.environ.get("SEARXNG_URL", "http://127.0.0.1:8004")
MAX_BYTES, MAX_TEXT = 3_000_000, 20_000
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
pace = asyncio.Lock()
parse_slots = asyncio.Semaphore(4)


class PublicOnly(httpcore.AsyncNetworkBackend):
    """Yalnızca genel internet adreslerine bağlanır. Ad çözümü ile bağlantı aynı adresi kullanır;
    böylece sonradan iç ağa yönlenen alan adları işe yaramaz."""

    def __init__(self):
        self.inner = httpcore.AnyIOBackend()

    async def connect_tcp(self, host, port, timeout=None, local_address=None, socket_options=None):
        if port not in (80, 443):
            raise httpcore.ConnectError("port")
        try:
            found = await asyncio.wait_for(asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM), 5)
        except (OSError, asyncio.TimeoutError, UnicodeError):
            raise httpcore.ConnectError("dns")
        ips = [ipaddress.ip_address(f[4][0]) for f in found]
        if not ips or not all(public_ip(ip) for ip in ips):
            raise httpcore.ConnectError("private")
        ips.sort(key=lambda ip: ip.version)
        return await self.inner.connect_tcp(str(ips[0]), port, timeout, local_address, socket_options)

    async def connect_unix_socket(self, *a, **k):
        raise httpcore.ConnectError("unix")

    async def sleep(self, seconds):
        await self.inner.sleep(seconds)


def public_ip(ip):
    if ip.version == 6:
        inner = ip.ipv4_mapped or ip.sixtofour or (ip.teredo[1] if ip.teredo else None)
        if inner:
            return public_ip(inner)
        if ip in ipaddress.ip_network("64:ff9b::/96"):
            return False
    return ip.is_global and not ip.is_multicast


def web_client():
    transport = httpx.AsyncHTTPTransport(retries=0)
    transport._pool = httpcore.AsyncConnectionPool(ssl_context=httpx.create_ssl_context(), max_connections=40, network_backend=PublicOnly())
    return httpx.AsyncClient(transport=transport, timeout=httpx.Timeout(8, connect=5), trust_env=False, follow_redirects=False,
                             headers={"User-Agent": "Mozilla/5.0 (compatible; web-reader/1.0)", "Accept": "text/html,text/plain;q=0.9", "Accept-Language": "tr,en;q=0.8"})


class Query(BaseModel):
    q: str = Field(min_length=1, max_length=300)
    lang: str = "tr"


class Page(BaseModel):
    url: str = Field(max_length=2000)


@app.get("/health")
async def health():
    if KEY:
        return {"ready": True, "engine": "brave"}
    try:
        async with httpx.AsyncClient(timeout=3, trust_env=False) as c:
            return {"ready": (await c.get(SEARXNG + "/healthz")).status_code == 200, "engine": "searxng"}
    except httpx.HTTPError:
        return {"ready": False, "engine": "searxng"}


async def searxng(b):
    async with httpx.AsyncClient(timeout=15, trust_env=False) as c:
        r = await c.get(SEARXNG + "/search", params={"q": b.q, "format": "json", "language": "en-US" if b.lang == "en" else "tr-TR", "safesearch": 1})
    if r.status_code != 200:
        print("arama hatası", r.status_code, r.text[:200], flush=True)
        raise HTTPException(502, "search_failed")
    d = r.json()
    if not d.get("results") and d.get("unresponsive_engines"):
        print("arama motorları yanıtsız", d["unresponsive_engines"], flush=True)
        raise HTTPException(502, "search_failed")
    return [{"title": plain(x.get("title"))[:200], "url": x["url"], "text": plain(x.get("content"))[:2000]}
            for x in d["results"][:8] if str(x.get("url", "")).startswith(("http://", "https://"))]


def plain(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()


@app.post("/search")
async def search(b: Query):
    if not KEY:
        return await searxng(b)
    params = {"q": b.q, "count": 8, "safesearch": "moderate", "extra_snippets": "true", "search_lang": "en" if b.lang == "en" else "tr"}
    async with httpx.AsyncClient(timeout=10, trust_env=False) as c:
        for wait in (1.1, 2, 0):
            async with pace:  # ücretsiz kota saniyede bir istek kabul eder
                r = await c.get(API, params=params, headers={"X-Subscription-Token": KEY, "Accept": "application/json"})
                if r.status_code == 429 and wait:
                    await asyncio.sleep(wait)
                    continue
            break
    if r.status_code != 200:
        print("arama hatası", r.status_code, r.text[:200], flush=True)
        raise HTTPException(502, "search_failed")
    found = (r.json().get("web") or {}).get("results") or []
    return [{"title": plain(x.get("title"))[:200], "url": x["url"], "text": "\n".join(map(plain, [x.get("description"), *(x.get("extra_snippets") or [])]))[:2000]}
            for x in found if str(x.get("url", "")).startswith(("http://", "https://"))]


def extract(raw, kind, charset):
    if kind == "text/plain":
        return "", raw.decode(charset or "utf-8", "replace")[:MAX_TEXT]
    soup = BeautifulSoup(raw, "lxml", from_encoding=charset)
    title = soup.title.get_text(" ", strip=True)[:200] if soup.title else ""
    for t in soup(["script", "style", "noscript", "template", "svg", "nav", "footer", "aside", "form", "iframe", "header"]):
        t.decompose()
    body = soup.find("article") or soup.find("main") or soup.body or soup
    text = body.get_text("\n", strip=True)
    if len(text) < 400 and soup.body:
        text = soup.body.get_text("\n", strip=True)
    return title, re.sub(r"\n{2,}", "\n", text)[:MAX_TEXT]


REPO = re.compile(r"^https?://(?:www\.)?github\.com/([\w.-]{1,100})/([\w.-]{1,100}?)(?:\.git)?(?:/tree/([\w./-]{1,200}?))?/?$")
MAX_REPO = 95_000_000


@app.post("/repo")
async def repo(b: Page):
    """Herkese açık GitHub deposunu zip olarak verir. Yalnızca codeload.github.com adresine gider."""
    m = REPO.match(b.url.strip())
    if not m or ".." in b.url:
        raise HTTPException(422, "unreadable")
    owner, name, ref = m.groups()
    url = f"https://codeload.github.com/{owner}/{name}/zip/{'refs/heads/' + ref if ref else 'HEAD'}"

    async def body():
        async with web_client() as c, c.stream("GET", url, timeout=httpx.Timeout(60, connect=5)) as r:
            if r.status_code != 200:
                return
            size = 0
            async for part in r.aiter_bytes():
                size += len(part)
                if size > MAX_REPO:
                    return
                yield part
            yield b""
    return StreamingResponse(body(), media_type="application/zip")


@app.post("/read")
async def read(b: Page):
    try:
        return await asyncio.wait_for(fetch(b.url), 15)
    except (httpx.HTTPError, httpcore.NetworkError, httpx.InvalidURL, ValueError, LookupError, asyncio.TimeoutError):
        raise HTTPException(422, "unreadable")


async def fetch(url):
    async with web_client() as c:
        for _ in range(5):
            u = urlsplit(url)
            if u.scheme not in ("http", "https") or not u.hostname or u.username:
                raise ValueError("url")
            async with c.stream("GET", url) as r:
                if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                    url = urljoin(url, r.headers["location"])
                    continue
                kind = r.headers.get("content-type", "").split(";")[0].strip().lower()
                if r.status_code != 200 or kind not in ("text/html", "application/xhtml+xml", "text/plain"):
                    raise ValueError("type")
                raw = b""
                async for part in r.aiter_bytes():
                    raw += part
                    if len(raw) > MAX_BYTES:
                        break
                async with parse_slots:
                    title, text = await asyncio.to_thread(extract, raw, kind, r.charset_encoding)
                return {"title": title, "text": text.replace("\0", ""), "url": url}
    raise ValueError("redirects")
