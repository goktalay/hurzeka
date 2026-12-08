"""Ses -> metin servisi (Whisper). vLLM ortamındaki Python ile çalışır; ses kaydı saklanmaz."""
import json
import os
import subprocess
import tempfile
import threading

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool
from starlette.responses import StreamingResponse
from transformers import AutoProcessor, WhisperForConditionalGeneration

path = os.environ.get("STT_PATH", "/nvme0n1-disk/hurzeka/models/whisper-turbo")
processor = AutoProcessor.from_pretrained(path)
model = WhisperForConditionalGeneration.from_pretrained(path, dtype=torch.float16).to("cuda").eval()
lock = threading.Lock()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
RATE, MAX_SECONDS, MAX_LONG = 16_000, 120, 2 * 3600


def decode(raw: bytes, seconds: int):
    with tempfile.NamedTemporaryFile() as f:
        f.write(raw)
        f.flush()
        p = subprocess.run(
            ["ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe", "-format_whitelist", "matroska,webm,mov,mp4,ogg,wav",
             "-i", f.name, "-vn", "-t", str(seconds), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "pipe:1"], capture_output=True, timeout=30 if seconds == MAX_SECONDS else 300)
    audio = np.frombuffer(p.stdout, np.float32)
    if p.returncode or not len(audio):
        raise HTTPException(422, "audio_unreadable")
    return audio


def pieces(audio):
    start = 0
    while start < len(audio):
        end = min(start + 29 * RATE, len(audio))
        if end < len(audio):  # kelimeyi bölmemek için son 5 saniyedeki en sessiz yerden kes
            tail = audio[end - 5 * RATE:end].reshape(-1, 1600)
            end = end - 5 * RATE + (int((tail ** 2).mean(1).argmin()) + 1) * 1600
        yield start, end
        start = end


def spoken(audio) -> bool:
    # Sessizlikte Whisper cümle uydurabilir. Eşik arka plana göredir: kısık konuşma geçer, düz gürültü geçmez.
    level = np.sqrt((audio[:len(audio) // 480 * 480].reshape(-1, 480) ** 2).mean(1))
    if len(level) < 8 or (level > max(0.0008, 3 * np.percentile(level, 10))).sum() < 8:
        return False
    return True


def recognise(audio, lang) -> str:
    """Kilit parça başına alınır: uzun bir video, mikrofonla yazanları bekletmez. lang None ise dil algılanır."""
    with lock, torch.inference_mode():
        x = processor(audio, sampling_rate=RATE, return_tensors="pt", return_attention_mask=True).to("cuda")
        ids = model.generate(x.input_features.half(), attention_mask=x.attention_mask, language=lang, task="transcribe", max_new_tokens=440)
    return processor.batch_decode(ids, skip_special_tokens=True)[0].strip()


def work(raw: bytes, lang: str) -> str:
    audio = decode(raw, MAX_SECONDS)
    if not spoken(audio):
        raise HTTPException(422, "no_speech")
    return " ".join(t for t in (recognise(audio[a:b], lang) for a, b in pieces(audio)) if t)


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


@app.post("/transcribe-long")
async def transcribe_long(request: Request):
    """Video ve ses dosyaları: her satır bir parça, {"at": saniye, "text": ..., "done": 0-1}."""
    audio = await run_in_threadpool(decode, await request.body(), MAX_LONG)

    def lines():
        for a, b in pieces(audio):
            text = recognise(audio[a:b], None) if spoken(audio[a:b]) else ""
            yield json.dumps({"at": a / RATE, "text": text, "done": b / len(audio)}) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson")
