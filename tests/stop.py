"""Durdurma testi: bağlantı kesilince üretim durmalı, yarım yanıt saklanmalı."""
import asyncio, sys
import httpx
sys.argv = sys.argv[:1]
src = open(__file__.replace("stop.py", "e2e.py")).read().replace("asyncio.run(main())", "")
exec(src)
async def active():
    async with httpx.AsyncClient() as h:
        t = (await h.get("http://127.0.0.1:8001/metrics")).text
    return sum(float(l.split()[-1]) for l in t.splitlines() if l.startswith("vllm:num_requests_running"))
async def run():
    c, _ = await member("10.0.9.9"); cid = None; n = 0
    try:
        async with c.stream("POST", "/api/chat", json={"text": "Osmanlı tarihini çok uzun anlat."}) as r:
            async for l in r.aiter_lines():
                if '"start"' in l: cid = json.loads(l[6:])["conversation_id"]
                n += '"delta"' in l
                if n > 60: break
        for i in range(8):
            await asyncio.sleep(1); m = (await c.get(f"/api/conversations/{cid}")).json()
            print(i + 1, "sn: mesaj", len(m), "çalışan istek", await active())
            if len(m) == 2: break
        ok("yarım yanıt saklandı", len(m) == 2 and m[1]["content"]); ok("üretim durdu", await active() == 0)
    finally: await c.post("/api/account/delete", json={"password": PW})
    sys.exit(bool(bad))
asyncio.run(run())
