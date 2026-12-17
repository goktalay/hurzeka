package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// Ajan klasörü: adın geçerliliği, listeleme, kurallar ve hazır komutlar.
func TestAgents(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HURZEKA_CONFIG_DIR", dir)

	for _, bad := range []string{"", ".gizli", "a/b", `a\b`, "c:ad", string(make([]byte, 41))} {
		if validAgent(bad) {
			t.Errorf("geçersiz ad kabul edildi: %q", bad)
		}
	}
	for _, good := range []string{"solidcraft", "fusion-360", "kod_ajani", "çizim"} {
		if !validAgent(good) {
			t.Errorf("geçerli ad reddedildi: %q", good)
		}
	}

	// Klasör yokken de boş liste dönmeli: nil, sunucuya "agents": null olarak gider ve istek reddedilir.
	got := agentNames()
	if len(got) != 0 {
		t.Fatalf("ajan klasörü yokken liste boş olmalı, %v geldi", got)
	}
	if b, err := json.Marshal(map[string]any{"agents": got}); err != nil || string(b) != `{"agents":[]}` {
		t.Fatalf("boş liste JSON'da [] olmalı: %s %v", b, err)
	}

	mk := func(name string, files map[string]string) {
		t.Helper()
		for p, body := range files {
			full := filepath.Join(dir, "agents", name, p)
			if err := os.MkdirAll(filepath.Dir(full), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(full, []byte(body), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	mk("solidcraft", map[string]string{"agent.md": "ölçüler parametre olsun", "commands/parca.md": "yeni parça tasarla"})
	mk("bos", map[string]string{"commands/x.md": "x"})
	if err := os.WriteFile(filepath.Join(dir, "agents", "not-a-dir.md"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}

	names := agentNames()
	if len(names) != 2 || names[0] != "bos" || names[1] != "solidcraft" {
		t.Fatalf("liste sıralı iki ajan olmalı, %v geldi", names)
	}
	if got := agentRules("solidcraft"); got != "ölçüler parametre olsun" {
		t.Errorf("kurallar okunmadı: %q", got)
	}
	if got := agentRules("bos"); got != "" {
		t.Errorf("kural dosyası yokken boş olmalı: %q", got)
	}
	if got := agentRules("yok"); got != "" {
		t.Errorf("olmayan ajanın kuralı boş olmalı: %q", got)
	}
	if p := agentCommand("solidcraft", "parca"); p == "" {
		t.Error("hazır komut bulunamadı")
	}
	for _, bad := range [][2]string{{"solidcraft", "yok"}, {"solidcraft", "../agent"}, {"yok", "parca"}, {"solidcraft", "commands"}} {
		if p := agentCommand(bad[0], bad[1]); p != "" {
			t.Errorf("olmaması gereken komut döndü: %v -> %s", bad, p)
		}
	}
}

// Hazır komut: proje klasöründeki dosya ajanınkini bastırır, yoksa ajanınki kullanılır.
func TestExpandAgentCommand(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HURZEKA_CONFIG_DIR", dir)
	root := t.TempDir()
	write := func(p, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(dir, "agents", "cad", "commands", "olc.md"), "ajanın ölçme isteği")
	write(filepath.Join(dir, "agents", "cad", "commands", "ortak.md"), "ajan sürümü")
	write(filepath.Join(root, ".hurzeka", "commands", "ortak.md"), "proje sürümü")

	s := &session{root: root, agent: "cad"}
	if got := s.expand("/olc"); got != "ajanın ölçme isteği" {
		t.Errorf("ajanın komutu çalışmadı: %q", got)
	}
	if got := s.expand("/ortak"); got != "proje sürümü" {
		t.Errorf("projedeki komut öncelikli olmalı: %q", got)
	}
	if got := s.expand("/olc kutuyu"); got != "ajanın ölçme isteği\n\nkutuyu" {
		t.Errorf("komuta eklenen metin kaybolmuş: %q", got)
	}
	s.agent = ""
	if got := s.expand("/olc"); got != "/olc" {
		t.Errorf("ajan seçili değilken komut çalışmamalı: %q", got)
	}
}

// Ajanı istekten kendi seçmesi: anahtar kelimeler agent.md'deki "Ne zaman:" satırından,
// o yoksa addan, komutlardan ve MCP sunucularının adlarından gelir.
func TestAutoAgent(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HURZEKA_CONFIG_DIR", dir)
	write := func(p, body string) {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(dir, "agents", "solidcraft", "agent.md"),
		"# SolidCraft\n\nNe zaman: parça, 3b, baskı, parametrik, step\n\nÖlçüler parametre olsun.\n")
	write(filepath.Join(dir, "agents", "fusion", "agent.md"),
		"# Fusion\n- When: fusion, montaj, bileşen\n")
	write(filepath.Join(dir, "agents", "kodlama", "commands", "testler.md"), "testleri çalıştır")

	for _, c := range []struct{ text, want string }{
		{"şu kutuya 3B baskı için delik aç", "solidcraft"},
		{"PARÇANIN ölçüsünü büyüt", "solidcraft"},
		{"montajdaki bileşeni yerinden oynat", "fusion"},
		{"Fusion'da ölçüyü değiştir", "fusion"},
		{"testler çalışsın", "kodlama"},
		{"bugün hava nasıl", ""},
		{"", ""},
	} {
		if got := autoAgent(c.text); got != c.want {
			t.Errorf("autoAgent(%q) = %q, beklenen %q", c.text, got, c.want)
		}
	}

	// Elle seçim otomatiği durdurur; /ajan oto geri açar.
	s := &session{root: t.TempDir()}
	s.autoPick("parça tasarla")
	if s.agent != "solidcraft" {
		t.Fatalf("otomatik seçim olmadı: %q", s.agent)
	}
	s.pinned = true
	s.autoPick("montajdaki bileşeni oynat")
	if s.agent != "solidcraft" {
		t.Errorf("elle seçim bozuldu: %q", s.agent)
	}
	s.pinned = false
	s.autoPick("montajdaki bileşeni oynat")
	if s.agent != "fusion" {
		t.Errorf("otomatik seçim geri açılmadı: %q", s.agent)
	}
	s.autoPick("bugün hava nasıl")
	if s.agent != "fusion" {
		t.Errorf("hiçbiri tutmayınca ajan değişmemeli: %q", s.agent)
	}
}
