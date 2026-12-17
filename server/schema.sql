CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  pw_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  terms_accepted_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen timestamptz;
-- Sütun eklendiğinde var olan üyeler onaylı kalır; sonraki kayıtlar yönetici onayı bekler.
ALTER TABLE users ADD COLUMN IF NOT EXISTS approved boolean NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN approved SET DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_balance bigint NOT NULL DEFAULT 200000;
-- approved ile aynı yöntem: eski üyeler doğrulanmış sayılır.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT true;
ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT 'tr';
-- Maillerdeki tek kullanımlık bağlantılar; yalnızca özeti saklanır.
CREATE TABLE IF NOT EXISTS links (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL,
  expires_at timestamptz NOT NULL
);
-- Gönderim kuyruğu; satır gönderilince silinir.
CREATE TABLE IF NOT EXISTS mails (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rcpt text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  html text NOT NULL,
  tries int NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hurzeka-mail') THEN
    GRANT SELECT, UPDATE, DELETE ON mails TO "hurzeka-mail";
  END IF;
END $$;
-- Yenilenen paketler. Token miktarı yönetim panelinden değişir. Paketi olmayan üye (plan NULL) sınırsızdır.
CREATE TABLE IF NOT EXISTS plans (
  id text PRIMARY KEY,
  period interval NOT NULL,
  tokens bigint NOT NULL
);
INSERT INTO plans(id,period,tokens) VALUES ('daily','1 day',100000), ('weekly','7 days',500000), ('monthly','1 month',2000000) ON CONFLICT DO NOTHING;
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan text REFERENCES plans;
ALTER TABLE users ADD COLUMN IF NOT EXISTS renews_at timestamptz;
ALTER TABLE users ALTER COLUMN token_balance SET DEFAULT 0;
CREATE TABLE IF NOT EXISTS token_grants (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  amount bigint NOT NULL,
  granted_by uuid REFERENCES users ON DELETE SET NULL,
  at timestamptz NOT NULL DEFAULT now()
);
-- Üye başına yük; mesaj içeriği tutmaz, sohbet silinse de kalır, hesapla birlikte silinir.
CREATE TABLE IF NOT EXISTS usage (
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  prompt_tokens int NOT NULL,
  completion_tokens int NOT NULL,
  seconds real NOT NULL
);
CREATE INDEX IF NOT EXISTS usage_user ON usage (user_id, at);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  title text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Sohbete özel ayarlar
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS instructions text NOT NULL DEFAULT '';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS length text NOT NULL DEFAULT 'normal';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS creativity text NOT NULL DEFAULT 'balanced';
CREATE INDEX IF NOT EXISTS conv_user ON conversations (user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS messages (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  content text NOT NULL,
  blocked boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reasoning text NOT NULL DEFAULT '';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS think_seconds real NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS prompt_tokens int NOT NULL DEFAULT 0;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS completion_tokens int NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS msg_conv ON messages (conversation_id, id);
CREATE TABLE IF NOT EXISTS files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  message_id bigint REFERENCES messages ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image','document')),
  size bigint NOT NULL,
  text text NOT NULL DEFAULT '',
  truncated boolean NOT NULL DEFAULT false,
  images int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS files_msg ON files (message_id);
CREATE INDEX IF NOT EXISTS files_user ON files (user_id);
-- Hız sınırları ve kullanım; mesaj içeriği tutmaz.
CREATE TABLE IF NOT EXISTS events (
  key text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_key ON events (key, at);

ALTER TABLE sessions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip text NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device text NOT NULL DEFAULT '';
-- Üye kayıtları: giriş, parola, üyelik işlemleri. Mesaj içeriği tutmaz, 90 gün sonra silinir.
CREATE TABLE IF NOT EXISTS logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  detail text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '',
  device text NOT NULL DEFAULT '',
  actor uuid REFERENCES users ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS logs_user ON logs (user_id, id DESC);
CREATE TABLE IF NOT EXISTS metrics (
  at timestamptz NOT NULL DEFAULT now(),
  gpu real, vram real, temp real, power real, cpu real, ram real, speed real, running real
);
CREATE INDEX IF NOT EXISTS metrics_at ON metrics (at);
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
-- Üyenin sorumluluk onayı: confirm satırı onay bekleyen yanıttır, accepted o sohbette onay verildiğini tutar.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS confirm boolean NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS accepted boolean NOT NULL DEFAULT false;
-- Paketler: ad, fiyat ve açık özellikler. Üyenin kendi ayarı (features) paketin önüne geçer.
ALTER TABLE plans ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT '';
ALTER TABLE plans ADD COLUMN IF NOT EXISTS price numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS features text[] NOT NULL DEFAULT '{think,documents,images,office,voice,media,faces}';
ALTER TABLE plans ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
UPDATE plans SET name=CASE id WHEN 'daily' THEN 'Günlük' WHEN 'weekly' THEN 'Haftalık' WHEN 'monthly' THEN 'Aylık' ELSE id END WHERE name='';
ALTER TABLE users ADD COLUMN IF NOT EXISTS features jsonb NOT NULL DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar bigint;
-- Kullanım geçmişinde sohbet adını üyenin kendisine göstermek için.
ALTER TABLE usage ADD COLUMN IF NOT EXISTS conversation_id uuid REFERENCES conversations ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS usage_conv ON usage (conversation_id);
-- Video ve ses arka planda işlenir.
ALTER TABLE files ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'ready';
ALTER TABLE files DROP CONSTRAINT IF EXISTS files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('image','document','media','archive','model'));

-- Arşivin içindekiler ve 3B modelin ölçüleri; yanıtın internet kaynakları.
ALTER TABLE files ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS sources jsonb NOT NULL DEFAULT '[]';
ALTER TABLE plans ALTER COLUMN features SET DEFAULT '{think,documents,images,office,voice,media,faces,archive,model,search}';
-- Yeni özellikler var olan paketlere bir kez eklenir; sonra panelden kapatılabilir.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM settings WHERE key='added_tools') THEN
    UPDATE plans SET features=ARRAY(SELECT DISTINCT unnest(features||'{archive,model,search}'::text[]));
    UPDATE settings SET value=value||'["archive","model","search"]'::jsonb WHERE key='free_features';
    INSERT INTO settings VALUES ('added_tools','true');
  END IF;
END $$;
-- Arama motoruna giden sorgu sayısı, aylık sınır için. Kimin ne aradığı yazılmaz.
CREATE TABLE IF NOT EXISTS search_usage (month date PRIMARY KEY, n int NOT NULL);
-- KVKK md. 9: sunucu yurt dışında olduğu için verilen açık rızanın zamanı.
ALTER TABLE users ADD COLUMN IF NOT EXISTS abroad_consent_at timestamptz;
-- Hürzeka Code: masaüstü programının oturum anahtarları ve bağlanma istekleri. Anahtarların yalnızca özeti saklanır.
CREATE TABLE IF NOT EXISTS code_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used timestamptz
);
CREATE TABLE IF NOT EXISTS code_devices (
  device_hash text PRIMARY KEY,
  user_code text NOT NULL UNIQUE,
  name text NOT NULL,
  user_id uuid REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
ALTER TABLE plans ALTER COLUMN features SET DEFAULT '{think,documents,images,office,voice,media,faces,archive,model,search,code}';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM settings WHERE key='added_code') THEN
    UPDATE plans SET features=ARRAY(SELECT DISTINCT unnest(features||'{code}'::text[]));
    UPDATE settings SET value=value||'["code"]'::jsonb WHERE key='free_features';
    INSERT INTO settings VALUES ('added_code','true');
  END IF;
END $$;
ALTER TABLE usage ADD COLUMN IF NOT EXISTS code boolean NOT NULL DEFAULT false;

-- Sıra: üretim sürerken yazılan istekler. Sırası gelince sunucu kendisi başlatır; üye sayfayı kapatsa da işlenir.
CREATE TABLE IF NOT EXISTS queue (
  id bigserial PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  text text NOT NULL,
  file_ids uuid[] NOT NULL DEFAULT '{}',
  think boolean NOT NULL DEFAULT false,
  search boolean NOT NULL DEFAULT false,
  error text,  -- başlatılamadıysa nedeni; üye yeni istek yazınca yeniden denenir
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS queue_conversation ON queue(conversation_id, id);
-- Bir sohbetle paylaşılan öteki sohbetler: içerikleri o sohbetin bağlamına eklenir.
CREATE TABLE IF NOT EXISTS conversation_links (
  conversation_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  linked_id uuid NOT NULL REFERENCES conversations ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, linked_id)
);
-- Hafıza: üye hakkında sohbetlerden çıkarılan kalıcı notlar. Üye görür, siler, kapatabilir.
CREATE TABLE IF NOT EXISTS memories (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS memories_user ON memories(user_id, id);
ALTER TABLE users ADD COLUMN IF NOT EXISTS memory boolean NOT NULL DEFAULT true;

-- Yanıt uzunluğu sınırı kalktı: eski kayıtlı değer bir kez 0'a (sınırsız) çekilir; yönetici sonradan yeniden sınır koyabilir.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM settings WHERE key='unlimited_answers') THEN
    UPDATE settings SET value='0' WHERE key='max_tokens';
    INSERT INTO settings VALUES ('unlimited_answers','true');
  END IF;
END $$;

-- Hürzeka Code oturumları: yalnızca uzaktan kontrol açıkken siteden görünür. Kontrol kapatılınca kayıt
-- ve olayları hemen, bağlantı koparsa kısa bir bekleme sonunda silinir (program o sürede dönerse oturum
-- kaldığı yerden sürer); yazışmanın asıl kopyası kullanıcının bilgisayarındadır.
CREATE TABLE IF NOT EXISTS code_sessions (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  key_id uuid REFERENCES code_tokens ON DELETE SET NULL,
  name text NOT NULL,
  cwd text NOT NULL DEFAULT '',
  os text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  info jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS code_sessions_user ON code_sessions(user_id, seen_at DESC);
CREATE TABLE IF NOT EXISTS code_events (
  session_id text NOT NULL REFERENCES code_sessions ON DELETE CASCADE,
  n integer NOT NULL,
  event jsonb NOT NULL,
  PRIMARY KEY (session_id, n)
);

-- Ekipler: üyeler birbirini e-postayla davet eder; davet kabul edilince üyelik başlar.
CREATE TABLE IF NOT EXISTS teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  state text NOT NULL CHECK (state IN ('invited','active')),
  read_id bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user ON team_members(user_id);
CREATE TABLE IF NOT EXISTS team_messages (
  id bigserial PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES teams ON DELETE CASCADE,
  user_id uuid REFERENCES users ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_messages_team ON team_messages(team_id, id);
-- Code oturumu: uygulama açılınca kendiliğinden sürdürme ve ekiple paylaşma (team_write: ekip üyeleri mesaj da yazabilir).
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS autostart boolean NOT NULL DEFAULT false;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams ON DELETE SET NULL;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS team_write boolean NOT NULL DEFAULT false;

-- Ekip arkadaşları arasında birebir yazışma. Alıcı çevrimdışıyken de yazılır; read_at okunduğu anı tutar.
CREATE TABLE IF NOT EXISTS direct_messages (
  id bigserial PRIMARY KEY,
  from_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  to_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS direct_messages_pair ON direct_messages (least(from_id, to_id), greatest(from_id, to_id), id);
CREATE INDEX IF NOT EXISTS direct_messages_unread ON direct_messages (to_id) WHERE read_at IS NULL;
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS reply_to bigint;
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE team_messages ADD COLUMN IF NOT EXISTS reply_to bigint;
ALTER TABLE team_messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE team_messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
-- Tepkiler (kişi başına mesajda tek tepki) ve "benden sil". kind: d = birebir, g = ekip
CREATE TABLE IF NOT EXISTS talk_reactions (kind text NOT NULL, msg_id bigint NOT NULL, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, emoji text NOT NULL, PRIMARY KEY (kind, msg_id, user_id));
CREATE TABLE IF NOT EXISTS talk_hidden (kind text NOT NULL, msg_id bigint NOT NULL, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (kind, msg_id, user_id));
-- Serbest gruplar: ekipten bağımsız, kurucusu yönetir.
CREATE TABLE IF NOT EXISTS talk_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, owner_id uuid REFERENCES users ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS talk_group_members (group_id uuid NOT NULL REFERENCES talk_groups ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, read_id bigint NOT NULL DEFAULT 0, joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (group_id, user_id));
CREATE INDEX IF NOT EXISTS talk_group_members_user ON talk_group_members (user_id);
CREATE TABLE IF NOT EXISTS talk_group_messages (id bigserial PRIMARY KEY, group_id uuid NOT NULL REFERENCES talk_groups ON DELETE CASCADE, user_id uuid REFERENCES users ON DELETE SET NULL, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), reply_to bigint, edited_at timestamptz, deleted_at timestamptz);
CREATE INDEX IF NOT EXISTS talk_group_messages_group ON talk_group_messages (group_id, id);
-- Ek dosya (resim, ses, sesli mesaj, belge) ve iletme işareti: üç mesaj tablosunda aynı sütunlar.
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['direct_messages','team_messages','talk_group_messages'] LOOP
  EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS file_id uuid, ADD COLUMN IF NOT EXISTS file_name text, ADD COLUMN IF NOT EXISTS file_mime text, ADD COLUMN IF NOT EXISTS file_size bigint, '
    'ADD COLUMN IF NOT EXISTS file_kind text, ADD COLUMN IF NOT EXISTS file_secs real, ADD COLUMN IF NOT EXISTS file_w int, ADD COLUMN IF NOT EXISTS file_h int, ADD COLUMN IF NOT EXISTS forwarded boolean NOT NULL DEFAULT false', t);
END LOOP; END $$;
CREATE TABLE IF NOT EXISTS talk_stars (kind text NOT NULL, msg_id bigint NOT NULL, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (kind, msg_id, user_id));
-- Tarayıcı kapalıyken bildirim: abonelikler ve sunucunun imza anahtarı (yalnızca burada durur).
CREATE TABLE IF NOT EXISTS talk_push_subs (endpoint text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE, p256dh text NOT NULL, auth text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS talk_push_subs_user ON talk_push_subs (user_id);
CREATE TABLE IF NOT EXISTS talk_vapid (one boolean PRIMARY KEY DEFAULT true CHECK (one), private_key text NOT NULL, public_key text NOT NULL);
-- Mesajlaşma gizliliği: hide_online, no_read, no_delivered, dnd
ALTER TABLE users ADD COLUMN IF NOT EXISTS talk_prefs jsonb NOT NULL DEFAULT '{}';
-- Sol listede sohbet ve oturum rengi (boş: renksiz)
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '';
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '';

-- Sol listede sabitleme ve grup; yanıt beğenisi (1 beğeni, -1 beğenmeme).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS grp text NOT NULL DEFAULT '';
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS grp text NOT NULL DEFAULT '';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS rating smallint NOT NULL DEFAULT 0;

-- Sol listede okunmadı işareti ve arşiv.
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS unread boolean NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS unread boolean NOT NULL DEFAULT false;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

-- Hürzeka Code'un üyeye özel kalıcı hafızası: oturumlar ve bilgisayarlar arasında taşınan kısa notlar
CREATE TABLE IF NOT EXISTS code_memory (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  text       text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Zamanlanmış Code işleri: her gün belirlenen saatte, bağlı bilgisayarda o klasörde çalıştırılır
CREATE TABLE IF NOT EXISTS code_schedules (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key_id     uuid REFERENCES code_tokens ON DELETE CASCADE,
  cwd        text NOT NULL,
  text       text NOT NULL,
  minute     smallint NOT NULL,  -- gün içindeki dakika (İstanbul saati)
  mode       text NOT NULL DEFAULT 'edits',
  last_run   date,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Code oturumunun durum raporu: "neredeyiz" sorusunun yanıtı; yan paneldeki Durum sekmesinde gösterilir.
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT '';
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS status_at timestamptz;
ALTER TABLE code_sessions ADD COLUMN IF NOT EXISTS status_n integer NOT NULL DEFAULT 0;
