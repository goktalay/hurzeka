"""Ses -> metin servisi (Whisper). vLLM ortamındaki Python ile çalışır; ses kaydı saklanmaz."""
import os
import subprocess
import tempfile
import threading

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from transformers import AutoProcessor, WhisperForConditionalGeneration

path = os.environ.get("STT_PATH", "/nvme0n1-disk/hurzeka/models/whisper-turbo")
processor = AutoProcessor.from_pretrained(path)
model = WhisperForConditionalGeneration.from_pretrained(path, dtype=torch.float16).to("cuda").eval()
lock = threading.Lock()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
RATE, MAX_SECONDS = 16_000, 120


def work(raw: bytes, lang: str) -> str:
    with tempfile.NamedTemporaryFile() as f:
        f.write(raw)
        f.flush()
        p = subprocess.run(
            ["ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe", "-format_whitelist", "matroska,webm,mov,mp4,ogg,wav",
             "-i", f.name, "-vn", "-t", str(MAX_SECONDS), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "pipe:1"], capture_output=True, timeout=30)
    audio = np.frombuffer(p.stdout, np.float32)
    if p.returncode or not len(audio):
        raise HTTPException(422, "audio_unreadable")
    # Sessizlikte Whisper cümle uydurabilir. Eşik arka plana göredir: kısık konuşma geçer, düz gürültü geçmez.
    level = np.sqrt((audio[:len(audio) // 480 * 480].reshape(-1, 480) ** 2).mean(1))
    if len(level) < 8 or (level > max(0.0008, 3 * np.percentile(level, 10))).sum() < 8:
        raise HTTPException(422, "no_speech")
    out = []
    with lock, torch.inference_mode():
        start = 0
        while start < len(audio):
            end = min(start + 29 * RATE, len(audio))
            if end < len(audio):  # kelimeyi bölmemek için son 5 saniyedeki en sessiz yerden kes
                tail = audio[end - 5 * RATE:end].reshape(-1, 1600)
                end = end - 5 * RATE + (int((tail ** 2).mean(1).argmin()) + 1) * 1600
            x = processor(audio[start:end], sampling_rate=RATE, return_tensors="pt", return_attention_mask=True).to("cuda")
            ids = model.generate(x.input_features.half(), attention_mask=x.attention_mask, language=lang, task="transcribe", max_new_tokens=440)
            out.append(processor.batch_decode(ids, skip_special_tokens=True)[0].strip())
            start = end
    return " ".join(t for t in out if t)


def warm_up():
    """İlk çalıştırma 15-20 saniye sürer; bunu ilk kullanıcıya bekletmemek için açılışta yap."""
    x = processor(np.zeros(RATE, np.float32), sampling_rate=RATE, return_tensors="pt", return_attention_mask=True).to("cuda")
    with torch.inference_mode():
        model.generate(x.input_features.half(), attention_mask=x.attention_mask, language="tr", task="transcribe", max_new_tokens=8)


warm_up()


@app.post("/transcribe")
async def transcribe(request: Request, lang: str = "tr"):
    if lang not in ("tr", "en"):
        raise HTTPException(400, "invalid")
    text = await run_in_threadpool(work, await request.body(), lang)
    if not text:
        raise HTTPException(422, "no_speech")
    return {"text": text}
