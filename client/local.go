package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

// Bilgisayardaki arayüzün (masaüstü uygulaması) bağlandığı yerel sunucu. Yalnızca 127.0.0.1'i dinler,
// her istekte anahtar ister ve siteye hiç uğramaz: uzaktan kontrol kapalıyken de oturumlar buradan görülür.
type local struct {
	h     *host
	token string
	port  int
}

// Arayüzün sunucuyu bulduğu dosya: config.json'un yanında durur, yalnızca kullanıcı okuyabilir.
func localPath() string { return filepath.Join(filepath.Dir(configPath()), "local.json") }

func startLocal(h *host) (*local, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		ln.Close()
		return nil, err
	}
	l := &local{h: h, token: hex.EncodeToString(b), port: ln.Addr().(*net.TCPAddr).Port}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/state", l.guard(l.state))
	mux.HandleFunc("/api/start", l.guard(l.start))
	mux.HandleFunc("/api/events", l.guard(l.events))
	mux.HandleFunc("/api/send", l.guard(l.send))
	mux.HandleFunc("/api/stop", l.guard(l.stop))
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	note := map[string]any{"port": l.port, "token": l.token, "pid": os.Getpid(), "version": version}
	data, _ := json.Marshal(note)
	if err := os.MkdirAll(filepath.Dir(localPath()), 0o700); err != nil {
		ln.Close()
		return nil, err
	}
	if err := os.WriteFile(localPath(), data, 0o600); err != nil {
		ln.Close()
		return nil, err
	}
	go func() {
		if err := srv.Serve(ln); err != nil && err != http.ErrServerClosed {
			fmt.Fprintln(os.Stderr, "yerel sunucu durdu:", err)
		}
	}()
	return l, nil
}

func (l *local) close() {
	os.Remove(localPath())
}

// Anahtarı olmayan isteği geri çevirir; tarayıcıdan gelen istek de anahtarı ekleyemediği için giremez.
func (l *local) guard(next func(http.ResponseWriter, *http.Request)) func(http.ResponseWriter, *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {
		want := "Bearer " + l.token
		got := r.Header.Get("Authorization")
		if len(got) != len(want) || subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next(w, r)
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// Oturumu klasörüne göre bulur: yerel arayüz oturumları klasörle anar.
func (l *local) find(cwd string) *session {
	l.h.mu.Lock()
	defer l.h.mu.Unlock()
	return l.h.live[cwd]
}

type localSession struct {
	Cwd   string `json:"cwd"`
	State string `json:"state"`
	Mode  string `json:"mode"`
	Fast  bool   `json:"fast"`
	Agent string `json:"agent"`
	Head  int    `json:"head"`
}

func (l *local) state(w http.ResponseWriter, r *http.Request) {
	l.h.mu.Lock()
	list := make([]localSession, 0, len(l.h.live))
	for root, s := range l.h.live {
		list = append(list, localSession{root, s.nowState(), s.mode(), s.fast.Load(), s.agent, s.feed.head()})
	}
	l.h.mu.Unlock()
	writeJSON(w, map[string]any{
		"version":  version,
		"name":     l.h.cfg.Name,
		"dir":      l.h.dir(),
		"headless": l.h.headless,
		"agents":   agentNames(),
		"sessions": list,
	})
}

func (l *local) start(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Cwd  string `json:"cwd"`
		Pick bool   `json:"pick"`
	}
	_ = json.NewDecoder(r.Body).Decode(&b)
	dir := b.Cwd
	if dir == "" {
		dir = l.h.dir()
	}
	if b.Pick || !isDir(dir) {
		if l.h.headless {
			http.Error(w, "no_folder", http.StatusBadRequest)
			return
		}
		picked := pickFolder(msg("pickTitle"), dir)
		if picked == "" {
			writeJSON(w, map[string]any{"cwd": ""})
			return
		}
		dir = picked
		l.h.setDir(dir)
	}
	go l.h.start(dir, "", nil, "")
	writeJSON(w, map[string]any{"cwd": dir})
}

// Oturumun ekran akışı: after'dan sonrası. Yeni olay yoksa kısa bir süre bekler, böylece arayüz sürekli sormaz.
func (l *local) events(w http.ResponseWriter, r *http.Request) {
	s := l.find(r.URL.Query().Get("cwd"))
	if s == nil {
		http.Error(w, "no_session", http.StatusNotFound)
		return
	}
	after, _ := strconv.Atoi(r.URL.Query().Get("after"))
	if s.feed.head() <= after {
		s.feed.wait(after, 25*time.Second)
	}
	items, last := s.feed.since(after)
	writeJSON(w, map[string]any{
		"events": items,
		"n":      last,
		"state":  s.nowState(),
		"mode":   s.mode(),
		"fast":   s.fast.Load(),
		"agent":  s.agent,
	})
}

func (l *local) send(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Cwd string `json:"cwd"`
		answer
	}
	if err := json.NewDecoder(r.Body).Decode(&b); err != nil {
		http.Error(w, "bad_request", http.StatusBadRequest)
		return
	}
	s := l.find(b.Cwd)
	if s == nil {
		http.Error(w, "no_session", http.StatusNotFound)
		return
	}
	it := b.answer
	switch it.Type {
	case "message", "undo":
		select {
		case s.inbox <- it:
			s.setState("think")
		default:
			http.Error(w, "busy", http.StatusConflict)
			return
		}
	case "answer":
		select {
		case s.asked <- it:
		default:
			http.Error(w, "busy", http.StatusConflict)
			return
		}
	case "mode":
		s.setMode(it.Value)
	case "effort":
		s.setFast(it.Value == "fast")
	case "agent":
		if it.Text == "" || isDir(agentDir(it.Text)) {
			s.pickAgent(map[bool]string{true: "yok", false: it.Text}[it.Text == ""])
		}
	default:
		http.Error(w, "bad_request", http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]any{"ok": true})
}

func (l *local) stop(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Cwd string `json:"cwd"`
	}
	_ = json.NewDecoder(r.Body).Decode(&b)
	s := l.find(b.Cwd)
	if s == nil {
		http.Error(w, "no_session", http.StatusNotFound)
		return
	}
	s.interrupt()
	writeJSON(w, map[string]any{"ok": true})
}
