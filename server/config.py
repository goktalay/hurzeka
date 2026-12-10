from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="HZ_", env_file=".env", extra="ignore")
    database_url: str = "postgresql:///hurzeka"
    llm_url: str = "http://127.0.0.1:8001/v1"
    llm_key: str = "local"
    llm_model: str = "hurzeka"
    model_name: str = "Huihui-Qwen3.8-27B-abliterated"
    upload_dir: Path = Path("/nvme0n1-disk/hurzeka/uploads")
    web_dir: Path = Path(__file__).parent.parent / "web" / "dist"
    origins: str = "https://hurzeka.com,https://www.hurzeka.com"
    cookie_secure: bool = True
    session_days: int = 30
    site: str = "https://hurzeka.com"
    smtp_host: str = "smtp-relay.gmail.com"  # sunucu IP adresiyle yetkili, parola yok
    mail_from: str = "register@hurzeka.com"
    mails_per_day: int = 1500  # Google sınırının altında kalır
    stt_url: str = "http://127.0.0.1:8002"
    search_url: str = "http://127.0.0.1:8003"
    searches_per_day: int = 50        # üye başına, aramalı soru
    searches_per_month: int = 30_000  # tüm site, arama motoru sorgusu; Brave kullanılırsa ücret sınırı için düşür
    max_file_mb: int = 25
    max_media_mb: int = 95        # Cloudflare istek sınırı 100 MB
    max_media_minutes: int = 120
    face_dir: Path = Path("/nvme0n1-disk/hurzeka/models/face")
    matte_dir: Path = Path("/nvme0n1-disk/hurzeka/models/matte")  # arka plan kaldırma modeli (isnet.onnx)
    free_features: list[str] = ["think", "documents", "images", "office", "voice", "media", "faces", "archive", "model", "search", "code"]  # paketsiz üyeler
    # Aşağıdaki üçü ve kullanım sınırları yönetim panelinden değişir (settings tablosu bunların önüne geçer).
    registration_open: bool = True
    approval_required: bool = True
    default_plan: str | None = None  # None: yeni üye sınırsız
    # İçerik kuralları: level allow, confirm (üye onayı) ya da block. Panelden değişir.
    topics: list[dict] = []
    # Kasa: token birim fiyatı = maliyet x (1 + kâr katı) / beklenen aylık token. Panelden değişir.
    monthly_cost_usd: float = 1000
    profit_multiple: float = 2
    expected_monthly_tokens: int = 1_000_000_000
    max_files: int = 6
    user_storage_mb: int = 500
    max_images: int = 12          # vLLM --limit-mm-per-prompt ile aynı olmalı
    context_chars: int = 290_000  # geçmiş + belgeler için yaklaşık bütçe
    context_tokens: int = 262_144 # vLLM --max-model-len ile aynı olmalı
    max_tokens: int = 0  # yanıt başına üst sınır; 0: sınır yok, yanıt bağlam penceresi dolana kadar sürebilir
    messages_per_hour: int = 60
    concurrent_per_user: int = 2
    queue_max: int = 5  # bir sohbette sırada bekleyebilecek istek


cfg = Settings()
