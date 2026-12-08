"""Yönetim paneli uçları. Sohbet içeriği bilerek gösterilmez."""
import asyncio
import os
import re
import shutil

import httpx


def metric(text, name):
    v = [float(m) for m in re.findall(rf"^{re.escape(name)}(?:\{{[^}}]*\}})? ([\d.eE+-]+)$", text, re.M)]
    return sum(v) if v else None


async def scrape(url):
    try:
        async with httpx.AsyncClient(timeout=3) as c:
            return (await c.get(url)).text
    except httpx.HTTPError:
        return ""


def cpu():
    f = [int(x) for x in open("/proc/stat").readline().split()[1:9]]
    return sum(f), f[3] + f[4]


async def system(llm_url, upload_dir):
    llm = llm_url.removesuffix("/v1") + "/metrics"
    (t0, i0), m0 = cpu(), await scrape(llm)
    start = asyncio.get_running_loop().time()
    await asyncio.sleep(1)
    gpu, m1 = await asyncio.gather(scrape("http://127.0.0.1:9835/metrics"), scrape(llm))
    took = asyncio.get_running_loop().time() - start
    t1, i1 = cpu()
    mem = {k: int(v) * 1024 for k, v in re.findall(r"^(MemTotal|MemAvailable):\s+(\d+)", open("/proc/meminfo").read(), re.M)}
    a, b = metric(m0, "vllm:generation_tokens_total"), metric(m1, "vllm:generation_tokens_total")
    disk = shutil.disk_usage(upload_dir)
    g = lambda n: metric(gpu, "nvidia_smi_" + n)
    return {
        "gpu": {"util": g("utilization_gpu_ratio"), "temp": g("temperature_gpu"), "power": g("power_draw_watts"),
                "mem_used": g("memory_used_bytes"), "mem_total": g("memory_total_bytes")},
        "model": {"running": metric(m1, "vllm:num_requests_running"), "waiting": metric(m1, "vllm:num_requests_waiting"),
                  "tokens_per_s": (b - a) / took if a is not None and b is not None else None},
        "cpu": 1 - (i1 - i0) / max(t1 - t0, 1), "cores": os.cpu_count(),
        "ram_used": mem["MemTotal"] - mem["MemAvailable"], "ram_total": mem["MemTotal"],
        "disk_used": disk.used, "disk_total": disk.total,
    }


USERS = """
SELECT u.id, u.email, u.name, u.active, u.is_admin, u.approved, u.email_verified, u.token_balance, u.plan, u.renews_at, u.created_at, u.last_seen,
  coalesce(x.n,0) AS answers, coalesce(x.n24,0) AS answers_24h, coalesce(x.tok,0) AS tokens, coalesce(x.tok24,0) AS tokens_24h,
  coalesce(x.sec24,0) AS seconds_24h,
  (SELECT count(*) FROM conversations c WHERE c.user_id=u.id) AS chats,
  (SELECT coalesce(sum(size),0)::bigint FROM files f WHERE f.user_id=u.id) AS storage
FROM users u LEFT JOIN (
  SELECT user_id, count(*) n, sum(prompt_tokens+completion_tokens)::bigint tok,
    count(*) FILTER (WHERE at>now()-interval '24 hours') n24,
    (sum(prompt_tokens+completion_tokens) FILTER (WHERE at>now()-interval '24 hours'))::bigint tok24,
    sum(seconds) FILTER (WHERE at>now()-interval '24 hours') sec24
  FROM usage GROUP BY user_id) x ON x.user_id=u.id
ORDER BY tokens_24h DESC, u.last_seen DESC NULLS LAST, u.created_at DESC LIMIT 1000"""
