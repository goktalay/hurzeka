"""Yönetim paneli ölçümleri. Sohbet içeriği bilerek gösterilmez."""
import asyncio
import logging
import os
import re
import shutil
import time
from collections import deque

import httpx
import psutil

from .config import cfg

log = logging.getLogger("hurzeka")
FIELDS = ("gpu", "vram", "temp", "power", "cpu", "ram", "speed", "running")
STEP = 10
recent: deque = deque(maxlen=3600 // STEP)  # son bir saat: (zaman, *FIELDS)
live: deque = deque(maxlen=180)  # panel açıkken saniyelik ölçümler
watched = asyncio.Event()
watch_until = 0.0
totals: dict = {}


def metric(text, name):
    v = [float(m) for m in re.findall(rf"^{re.escape(name)}(?:\{{[^}}]*\}})? ([\d.eE+-]+)$", text, re.M)]
    return sum(v) if v else None


async def scrape(client, url):
    try:
        return (await client.get(url)).text
    except httpx.HTTPError:
        return ""


def watch():
    """Panel açık kaldıkça çağrılır; ölçüm 15 saniye boyunca saniyede bire çıkar."""
    global watch_until
    watch_until = time.time() + 15
    watched.set()


def mean(rows):
    return [sum(v) / len(v) if (v := [x for x in c if x is not None]) else None for c in zip(*rows)]


async def sampler(db):
    """Panel açıkken saniyede, kapalıyken 10 saniyede bir ölçer; dakikalık ortalamaları 8 gün saklanır."""
    for r in await db.fetch("SELECT * FROM metrics WHERE at>now()-interval '1 hour' ORDER BY at"):
        recent.append((r["at"].timestamp(), *(r[f] for f in FIELDS)))
    psutil.cpu_percent()
    last, minute, bucket, wait, closed = None, [], [], STEP, time.time()
    async with httpx.AsyncClient(timeout=5) as client:
        while True:
            watched.clear()
            if time.time() < watch_until:
                await asyncio.sleep(wait)
            else:
                try:
                    await asyncio.wait_for(watched.wait(), wait)
                except asyncio.TimeoutError:
                    pass
            began = time.time()
            try:
                gpu, llm = await asyncio.gather(scrape(client, "http://127.0.0.1:9835/metrics"), scrape(client, cfg.llm_url.removesuffix("/v1") + "/metrics"))
                g = lambda n: metric(gpu, "nvidia_smi_" + n)
                made, speed = metric(llm, "vllm:generation_tokens_total"), None
                if made is not None:
                    if last and made >= last[1]:
                        speed = (made - last[1]) / (began - last[0])
                    last = (began, made)
                mem, used, total = psutil.virtual_memory(), g("memory_used_bytes"), g("memory_total_bytes")
                util = g("utilization_gpu_ratio")
                row = (None if util is None else util * 100, used / total * 100 if used and total else None, g("temperature_gpu"), g("power_draw_watts"),
                       psutil.cpu_percent(), (mem.total - mem.available) / mem.total * 100, speed, metric(llm, "vllm:num_requests_running"))
                totals.update(vram_used=used, vram_total=total, ram_used=mem.total - mem.available, ram_total=mem.total, waiting=metric(llm, "vllm:num_requests_waiting"))
                live.append((began, *row))
                bucket.append(row)
                if began - closed >= STEP - 0.5:
                    minute.append(mean(bucket))
                    recent.append((began, *minute[-1]))
                    bucket, closed = [], began
                if len(minute) * STEP >= 60:
                    avg, minute = mean(minute), []
                    await db.execute(f"INSERT INTO metrics({','.join(FIELDS)}) VALUES({','.join(f'${i + 1}' for i in range(len(FIELDS)))})", *avg)
            except Exception:
                log.exception("sampler")
            wait = max(0.2, (1 if began < watch_until else STEP) - (time.time() - began))


async def history(db, span):
    if span == "hour":
        return STEP, [p for p in list(recent) if p[0] > time.time() - 3600]
    step, keep = {"day": (300, "24 hours"), "week": (1800, "7 days")}[span]
    rows = await db.fetch(f"SELECT floor(extract(epoch FROM at)/{step})*{step} AS t, {','.join(f'avg({f}) AS {f}' for f in FIELDS)} "
                          f"FROM metrics WHERE at>now()-interval '{keep}' GROUP BY 1 ORDER BY 1")
    return step, [(float(r["t"]), *(r[f] for f in FIELDS)) for r in rows]


# --- İşlemler ---------------------------------------------------------------

proc_lock = asyncio.Lock()
proc_cache: list = [0.0, None, None]  # zaman, sonuç, önceki disk/ağ sayaçları


def label(cmd, name):
    """Komut satırında parola ya da anahtar olabilir; yalnızca program ve betik adı gösterilir."""
    if not cmd:
        return name
    exe = os.path.basename(cmd[0].split(" ")[0]).rstrip(":") or name
    if exe.startswith(("python", "node", "bash", "sh")):
        if "-m" in cmd[1:3] and len(cmd) > cmd.index("-m") + 1:
            return f"{exe} {cmd[cmd.index('-m') + 1]}"[:60]
        if len(cmd) > 1 and cmd[1].startswith("/"):
            return f"{exe} {os.path.basename(cmd[1])}"[:60]
    return exe[:60]


def unit(pid):
    try:
        found = re.findall(r"([\w@.\-]+)\.service", open(f"/proc/{pid}/cgroup").read())
        return found[-1] if found else ""
    except OSError:
        return ""


def read_processes():
    now, out = time.time(), []
    for p in psutil.process_iter():
        try:
            with p.oneshot():
                if p.pid == 2 or p.ppid() == 2:
                    continue  # çekirdek iş parçacıkları
                out.append({"pid": p.pid, "name": label(p.cmdline(), p.name()), "user": p.username(), "cpu": p.cpu_percent(), "mem": p.memory_info().rss,
                            "threads": p.num_threads(), "since": p.create_time(), "unit": unit(p.pid)})
        except (psutil.Error, OSError):
            continue
    d, n, before = psutil.disk_io_counters(), psutil.net_io_counters(), proc_cache[2]
    count = (now, d.read_bytes, d.write_bytes, n.bytes_recv, n.bytes_sent)
    rate = [(b - a) / (now - before[0]) for a, b in zip(before[1:], count[1:])] if before else [0, 0, 0, 0]
    mem, swap = psutil.virtual_memory(), psutil.swap_memory()
    out.sort(key=lambda x: (x["cpu"], x["mem"]), reverse=True)
    top = {x["pid"]: x for x in out[:150]} | {x["pid"]: x for x in sorted(out, key=lambda x: -x["mem"])[:150]}
    proc_cache[:] = [now, {
        "cores": psutil.cpu_percent(percpu=True), "load": os.getloadavg(), "uptime": now - psutil.boot_time(), "count": len(out),
        "ram_used": mem.total - mem.available, "ram_total": mem.total, "swap_used": swap.used, "swap_total": swap.total,
        "disk_read": rate[0], "disk_write": rate[1], "net_in": rate[2], "net_out": rate[3], "processes": list(top.values())}, count]


async def processes():
    async with proc_lock:
        if time.time() - proc_cache[0] > 1.5:
            await asyncio.to_thread(read_processes)
        return proc_cache[1]


# --- Sunucu -----------------------------------------------------------------

SERVICES = ("hurzeka-web", "hurzeka-llm", "hurzeka-stt", "hurzeka-mail", "hurzeka-tunnel", "postgresql@16-main", "hurzeka-backup")


async def services():
    p = await asyncio.create_subprocess_exec("systemctl", "show", *SERVICES, "--timestamp=unix", "-p", "ActiveState,SubState,ActiveEnterTimestamp,MemoryCurrent,Result,ExecMainExitTimestamp",
                                             stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    text = (await asyncio.wait_for(p.communicate(), 10))[0].decode()
    stamp = lambda v: int(v[1:]) if v.startswith("@") else None
    out = []
    for name, part in zip(SERVICES, text.strip().split("\n\n")):
        v = dict(x.split("=", 1) for x in part.splitlines())
        out.append({"name": name, "state": v.get("ActiveState"), "since": stamp(v.get("ActiveEnterTimestamp", "")), "ok": v.get("Result") == "success",
                    "ran": stamp(v.get("ExecMainExitTimestamp", "")), "mem": int(m) if (m := v.get("MemoryCurrent", "")).isdigit() else None})
    return out


def disks():
    return [{"name": n, "used": d.used, "total": d.total} for n, d in (("system", shutil.disk_usage("/")), ("data", shutil.disk_usage(cfg.upload_dir)))]


def device(agent: str) -> str:
    """Tarayıcı bilgisinin yalnızca okunur özeti saklanır."""
    first = lambda pairs: next((n for k, n in pairs if k in agent), "")
    browser = first((("HurzekaApp", "Uygulama"), ("Edg", "Edge"), ("OPR", "Opera"), ("SamsungBrowser", "Samsung Internet"), ("Firefox", "Firefox"), ("FxiOS", "Firefox"), ("CriOS", "Chrome"), ("Chrome", "Chrome"), ("Safari", "Safari")))
    system = first((("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"), ("Mac OS", "Mac"), ("Linux", "Linux")))
    return ", ".join(x for x in (browser, system) if x)


USERS = """
SELECT u.id, u.email, u.name, u.active, u.is_admin, u.approved, u.email_verified, u.token_balance, p.name AS plan, u.plan AS plan_id, u.renews_at, u.created_at, u.last_seen, u.avatar,
  coalesce(x.tok,0) AS tokens, coalesce(x.tok24,0) AS tokens_24h
FROM users u LEFT JOIN plans p ON p.id=u.plan LEFT JOIN (
  SELECT user_id, sum(prompt_tokens+completion_tokens)::bigint tok,
    (sum(prompt_tokens+completion_tokens) FILTER (WHERE at>now()-interval '24 hours'))::bigint tok24
  FROM usage GROUP BY user_id) x ON x.user_id=u.id
ORDER BY u.approved, u.last_seen DESC NULLS LAST, u.created_at DESC LIMIT 2000"""

COUNTS = """
SELECT (SELECT count(*) FROM users WHERE approved) AS members, (SELECT count(*) FROM users WHERE NOT approved) AS waiting,
  (SELECT count(*) FROM users WHERE last_seen>now()-interval '5 minutes') AS online,
  count(*) AS answers, coalesce(sum(prompt_tokens+completion_tokens),0)::bigint AS tokens FROM usage WHERE at>now()-interval '24 hours'"""

DETAIL = """
SELECT (SELECT count(*) FROM conversations WHERE user_id=$1) AS chats,
  (SELECT count(*) FROM files WHERE user_id=$1) AS files, (SELECT coalesce(sum(size),0)::bigint FROM files WHERE user_id=$1) AS storage,
  count(*) AS answers, coalesce(sum(prompt_tokens),0)::bigint AS tokens_in, coalesce(sum(completion_tokens),0)::bigint AS tokens_out,
  coalesce(sum(seconds),0)::float AS seconds FROM usage WHERE user_id=$1"""

# Günler Türkiye saatine göre.
DAILY = """
SELECT to_char(d,'YYYY-MM-DD') AS day, coalesce(sum(u.prompt_tokens+u.completion_tokens),0)::bigint AS tokens, count(u.at) AS answers
FROM generate_series((now() AT TIME ZONE 'Europe/Istanbul')::date-29, (now() AT TIME ZONE 'Europe/Istanbul')::date, interval '1 day') d
LEFT JOIN usage u ON u.user_id=$1 AND (u.at AT TIME ZONE 'Europe/Istanbul')::date=d::date GROUP BY d ORDER BY d"""
