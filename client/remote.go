package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"sync"
	"time"
)

// Uzaktan kontrol: oturum bu bilgisayarda çalışır, mesajlar ve onaylar sitedeki Code sayfasından gelir.
type remote struct {
	id      string
	token   string
	mu      sync.Mutex
	pending []map[string]any
	msgs    chan string
	answers chan answer
}

type answer struct {
	Type  string `json:"type"`
	Text  string `json:"text"`
	Ask   string `json:"ask"`
	Value string `json:"value"`
}

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Olayı siteye gönderilmek üzere sıraya koyar. Uzaktan kontrol kapalıysa hiçbir şey yapmaz.
func (s *session) emit(kind string, fields ...string) {
	r := s.remote
	if r == nil {
		return
	}
	e := map[string]any{"type": kind}
	for i := 0; i+1 < len(fields); i += 2 {
		e[fields[i]] = fields[i+1]
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if n := len(r.pending); kind == "delta" && n > 0 && r.pending[n-1]["type"] == "delta" {
		r.pending[n-1]["text"] = r.pending[n-1]["text"].(string) + e["text"].(string)
		return
	}
	r.pending = append(r.pending, e)
}

func (r *remote) call(method, path string, body any, out any, timeout time.Duration) int {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, serverURL()+"/api/code/agent/"+path, rd)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.token)
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	res, err := (&http.Client{Timeout: timeout}).Do(req)
	if err != nil {
		return 0
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode == 200 && out != nil {
		_ = json.Unmarshal(raw, out)
	}
	return res.StatusCode
}

func (r *remote) gone(status int) {
	if status == 401 || status == 404 || status == 403 {
		fmt.Println("\n" + yellow(msg("remoteGone")))
		os.Exit(0)
	}
}

// Biriken olayları kısa aralıklarla gönderir; bağlantı koparsa aynı olayları yeniden dener.
func (r *remote) flush() {
	for {
		time.Sleep(200 * time.Millisecond)
		r.mu.Lock()
		batch := r.pending
		r.pending = nil
		r.mu.Unlock()
		for len(batch) > 0 {
			n := min(len(batch), 200)
			st := r.call("POST", r.id+"/events", map[string]any{"events": batch[:n]}, nil, 30*time.Second)
			r.gone(st)
			if st != 200 {
				time.Sleep(2 * time.Second)
				continue
			}
			batch = batch[n:]
		}
	}
}

// Siteden gelenleri bekler: mesaj, onay yanıtı, durdurma.
func (r *remote) poll(s *session) {
	for {
		var in struct {
			Items []answer `json:"items"`
		}
		st := r.call("GET", r.id+"/inbox", nil, &in, 40*time.Second)
		r.gone(st)
		if st != 200 {
			time.Sleep(2 * time.Second)
			continue
		}
		for _, it := range in.Items {
			switch it.Type {
			case "message":
				r.msgs <- it.Text
			case "answer":
				select {
				case r.answers <- it:
				default:
				}
			case "stop":
				s.interrupt()
			}
		}
	}
}

func (s *session) runRemote() {
	host, _ := os.Hostname()
	r := &remote{token: s.cfg.Token, msgs: make(chan string, 20), answers: make(chan answer, 20)}
	var out struct {
		ID string `json:"id"`
	}
	if st := r.call("POST", "open", map[string]string{"name": host, "cwd": s.root, "os": osName()}, &out, 30*time.Second); st != 200 || out.ID == "" {
		code := map[int]string{401: "unauthorized", 403: "forbidden", 429: "rate_limited"}[st]
		fail(fmt.Errorf("%s", msg("e_"+code)))
	}
	r.id = out.ID
	s.remote = r
	fmt.Printf("%s\n\n", fmt.Sprintf(msg("remoteOn"), s.root, serverURL()+"/code"))
	go r.flush()
	go r.poll(s)
	s.emit("idle")
	for text := range r.msgs {
		fmt.Println(accent("› ") + text)
		s.emit("user", "text", text)
		s.emit("busy")
		s.turn(text)
		s.emit("idle")
		fmt.Println()
	}
}

func (s *session) closeRemote() {
	if s.remote != nil {
		s.remote.call("POST", s.remote.id+"/close", map[string]string{}, nil, 5*time.Second)
	}
}
