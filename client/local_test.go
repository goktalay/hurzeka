package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

// Yerel sunucu: anahtarsız istek girmez, oturumlar ve akış anahtarla görünür.
func TestLocalAPI(t *testing.T) {
	t.Setenv("HURZEKA_CONFIG_DIR", t.TempDir())
	root := t.TempDir()
	s := &session{root: root, feed: newFeed(), inbox: make(chan answer, 4), asked: make(chan answer, 4)}
	h := &host{cfg: config{Name: "deneme", Dir: root}, live: map[string]*session{root: s}}
	l, err := startLocal(h)
	if err != nil {
		t.Fatal(err)
	}
	defer l.close()
	base := fmt.Sprintf("http://127.0.0.1:%d", l.port)

	get := func(path, token string) (int, string) {
		req, _ := http.NewRequest("GET", base+path, nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}

	if st, _ := get("/api/state", ""); st != 401 {
		t.Fatalf("anahtarsız istek girdi: %d", st)
	}
	if st, _ := get("/api/state", "yanlis"); st != 401 {
		t.Fatalf("yanlış anahtar girdi: %d", st)
	}
	st, body := get("/api/state", l.token)
	if st != 200 || !strings.Contains(body, root) || !strings.Contains(body, "deneme") {
		t.Fatalf("durum: %d %s", st, body)
	}

	s.emit("user", "text", "merhaba")
	s.emit("delta", "text", "ce")
	s.emit("delta", "text", "vap")
	st, body = get("/api/events?cwd="+root+"&after=0", l.token)
	if st != 200 {
		t.Fatalf("olaylar: %d %s", st, body)
	}
	var out struct {
		Events []map[string]any `json:"events"`
		N      int              `json:"n"`
	}
	if err := json.Unmarshal([]byte(body), &out); err != nil {
		t.Fatal(err)
	}
	if len(out.Events) != 2 || out.N != 2 {
		t.Fatalf("akış beklenmedik: %s", body)
	}
	if out.Events[1]["text"] != "cevap" { // okunmamış parçalar tek olayda birleşti
		t.Fatalf("parçalar birleşmedi: %s", body)
	}
	if st, _ := get("/api/events?cwd=/yok&after=0", l.token); st != 404 {
		t.Fatalf("olmayan oturum: %d", st)
	}

	// Okunmuş olaya ekleme yapılmaz: yeni parça yeni olay olur.
	s.emit("delta", "text", "!")
	_, body = get("/api/events?cwd="+root+"&after=2", l.token)
	out.Events = nil
	_ = json.Unmarshal([]byte(body), &out)
	if len(out.Events) != 1 || out.Events[0]["text"] != "!" || out.N != 3 {
		t.Fatalf("yeni olay beklenmedik: %s", body)
	}

	// Mesaj oturumun kutusuna düşer.
	req, _ := http.NewRequest("POST", base+"/api/send", strings.NewReader(`{"cwd":`+quote(root)+`,"type":"message","text":"selam"}`))
	req.Header.Set("Authorization", "Bearer "+l.token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("gönderme: %d", res.StatusCode)
	}
	select {
	case it := <-s.inbox:
		if it.Text != "selam" {
			t.Fatalf("mesaj: %q", it.Text)
		}
	case <-time.After(time.Second):
		t.Fatal("mesaj kutuya düşmedi")
	}

	if _, err := os.Stat(localPath()); err != nil {
		t.Fatalf("local.json yazılmadı: %v", err)
	}
	l.close()
	if _, err := os.Stat(localPath()); !os.IsNotExist(err) {
		t.Fatal("local.json silinmedi")
	}
}

func quote(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}
