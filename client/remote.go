package main

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/user"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Uzaktan kontrol: oturum bu bilgisayarda çalışır; sitedeki Code sekmesinde görünür, mesajlar ve onaylar oradan da verilebilir.
type remote struct {
	s       *session
	token   string
	mu      sync.Mutex
	id      string
	pending []map[string]any // gönderilmeyi bekleyen olaylar
	log     []map[string]any // oturumun ekran akışı; sunucu oturumu yitirirse baştan gönderilir
	size    int
	re      sync.Mutex
	resumed bool // sunucu saklanan oturumu sürdürdü
	off     atomic.Bool
	msgs    chan answer
	answers chan answer
}

type answer struct {
	Type   string   `json:"type"`
	Text   string   `json:"text"`
	Ask    string   `json:"ask"`
	Value  string   `json:"value"`
	Images []string `json:"images"` // mesaja eklenen görseller (data: adresleri)
}

func newID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Olayı siteye gönderilmek üzere sıraya koyar. Uzaktan kontrol kapalıysa hiçbir şey yapmaz.
func (s *session) emit(kind string, fields ...string) {
	e := map[string]any{"type": kind}
	for i := 0; i+1 < len(fields); i += 2 {
		e[fields[i]] = fields[i+1]
	}
	s.emitEvent(e)
}

// Anlık durumu değiştirir; sıradaki gönderimde siteye gider.
func (s *session) setState(v string) {
	if old, _ := s.state.Swap(v).(string); old != v {
		s.dirty.Store(true)
	}
}

func (s *session) nowState() string {
	v, _ := s.state.Load().(string)
	return v
}

func (s *session) emitEvent(e map[string]any) {
	r := s.remote
	if r == nil || r.off.Load() {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	text, _ := e["text"].(string)
	r.size += len(text)
	if n := len(r.pending); e["type"] == "delta" && n > 0 && r.pending[n-1]["type"] == "delta" {
		r.pending[n-1]["text"] = r.pending[n-1]["text"].(string) + text
		return
	}
	r.pending = append(r.pending, e)
	r.log = append(r.log, e)
	for len(r.log) > 2500 || (r.size > 2_500_000 && len(r.log) > 50) {
		old, _ := r.log[0]["text"].(string)
		r.size -= len(old)
		r.log = r.log[1:]
	}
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

// Bu bilgisayarın yerel ağ adresleri: "arayüz adres/önek". Sitedeki oturum panelinde sahibine gösterilir.
func localNets() []string {
	out := []string{}
	ifaces, _ := net.Interfaces()
	for _, i := range ifaces {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.IsLinkLocalUnicast() || len(out) >= 8 {
				continue
			}
			out = append(out, i.Name+" "+n.String())
		}
	}
	return out
}

func (r *remote) sid() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.id
}

func (r *remote) open() int {
	host, _ := os.Hostname()
	var out struct {
		ID      string `json:"id"`
		Resumed bool   `json:"resumed"`
	}
	who := ""
	if u, err := user.Current(); err == nil {
		who = u.Username
	}
	st := r.call("POST", "open", map[string]any{"name": host, "cwd": r.s.root, "os": osName() + " " + runtime.GOARCH, "user": who, "version": version, "nets": localNets(), "resume": r.s.resume}, &out, 30*time.Second)
	if st == 200 && out.ID == "" {
		st = 0
	}
	if st == 200 {
		r.mu.Lock()
		r.id = out.ID
		r.mu.Unlock()
		r.resumed = out.Resumed
		r.s.resume = out.ID
		r.s.save()
	}
	return st
}

// Sunucu oturumu tanımıyor. Sunucu yeniden başladıysa (404) yenisi açılır ve ekran akışı baştan gönderilir;
// bağlantı kaldırıldıysa uzaktan kontrol kapanır, terminaldeki oturum sürer.
func (r *remote) lost(id string, status int) {
	r.re.Lock()
	defer r.re.Unlock()
	if r.off.Load() || r.sid() != id {
		return
	}
	if status == 404 {
		status = r.open()
		if status == 200 {
			if !r.resumed { // sunucuda yazışma yok: ekran akışı baştan gönderilir
				r.mu.Lock()
				r.pending = append([]map[string]any{}, r.log...)
				r.mu.Unlock()
			}
			return
		}
	}
	if status == 401 || status == 403 || status == 410 { // bağlantı kaldırıldı ya da oturum siteden silindi
		r.off.Store(true)
		if status == 410 {
			r.s.resume = ""
			r.s.save()
			fmt.Println("\n" + yellow(msg("remoteDeleted")))
		} else {
			fmt.Println("\n" + yellow(msg("remoteGone")))
		}
		if r.s.lines == nil {
			r.s.quit()
		}
	}
}

func refused(status int) bool {
	return status == 401 || status == 403 || status == 404 || status == 410
}

// Biriken olayları kısa aralıklarla gönderir; bağlantı koparsa aynı olayları yeniden dener.
func (r *remote) flush() {
	for !r.off.Load() {
		time.Sleep(200 * time.Millisecond)
		r.mu.Lock()
		batch, id := r.pending, r.id
		r.pending = nil
		r.mu.Unlock()
		alone := r.s.dirty.Swap(false) // olay yokken de durum değişikliği gider
		for (len(batch) > 0 || alone) && !r.off.Load() {
			n := min(len(batch), 200)
			part := append([]map[string]any{}, batch[:n]...)
			st := r.call("POST", id+"/events", map[string]any{"events": part, "state": r.s.nowState(), "fast": r.s.fast.Load(), "mode": r.s.mode()}, nil, 30*time.Second)
			if st == 200 {
				batch, alone = batch[n:], false
			} else if refused(st) {
				r.lost(id, st) // yeniden açıldıysa akışın tamamı sıraya kondu; bu parça ayrıca gönderilmez
				r.s.dirty.Store(true)
				break
			} else {
				time.Sleep(2 * time.Second)
				if len(batch) == 0 {
					r.s.dirty.Store(true)
					break
				}
			}
		}
	}
}

// Siteden gelenleri bekler: mesaj, onay yanıtı, durdurma.
func (r *remote) poll() {
	for !r.off.Load() {
		var in struct {
			Items []answer `json:"items"`
		}
		id := r.sid()
		st := r.call("GET", fmt.Sprintf("%s/inbox?state=%s&fast=%t&mode=%s&agent=%s&agents=%s&cmds=%s", id, r.s.nowState(), r.s.fast.Load(), r.s.mode(),
			url.QueryEscape(r.s.agent), url.QueryEscape(strings.Join(agentNames(), ",")), url.QueryEscape(strings.Join(agentCommandNames(r.s.agent), ","))), nil, &in, 40*time.Second)
		if st != 200 {
			if refused(st) {
				r.lost(id, st)
			}
			time.Sleep(2 * time.Second)
			continue
		}
		for _, it := range in.Items {
			switch it.Type {
			case "message":
				select {
				case r.msgs <- it:
					r.s.setState("think") // sıradaki yoklama siteye "boşta" demesin
				default:
				}
			case "answer":
				select {
				case r.answers <- it:
				default:
				}
			case "undo": // son isteğin dosya değişikliklerini geri al; sıraya girer, istek sürerken çalışmaz
				select {
				case r.msgs <- it:
				default:
				}
			case "rpc": // yan panelin isteği: modelin işinden bağımsız yanıtlanır
				go r.rpc(it)
			case "stop":
				r.s.interrupt()
			case "mode":
				r.s.setMode(it.Value)
			case "agent": // sitedeki ajan seçimi; ad text ile gelir, boş ad ajanı kapatır
				if it.Text == "" || isDir(agentDir(it.Text)) {
					fmt.Println()
					r.s.pickAgent(map[bool]string{true: "yok", false: it.Text}[it.Text == ""])
				}
			case "effort":
				fmt.Println()
				r.s.setFast(it.Value == "fast")
			case "close":
				r.off.Store(true)
				r.call("POST", id+"/close", map[string]string{}, nil, 5*time.Second)
				fmt.Println("\n" + dim(msg("remoteOff")))
				if r.s.lines == nil {
					r.s.quit()
				}
				return
			}
		}
	}
}

// Uzaktan kontrolü açar. O ana kadarki konuşma da gönderilir ki sitede oturum baştan görünsün.
func (s *session) openRemote() bool {
	r := &remote{s: s, token: s.cfg.Token, msgs: make(chan answer, 20), answers: make(chan answer, 20)}
	if st := r.open(); st != 200 {
		code := map[int]string{401: "unauthorized", 403: "forbidden", 429: "rate_limited"}[st]
		fmt.Println(red(msg("e_" + code)))
		return false
	}
	s.remote = r
	for _, m := range s.msgs {
		if r.resumed { // yazışma sunucuda duruyor
			break
		}
		text, _ := m["content"].(string)
		if text == "" {
			continue
		}
		switch m["role"] {
		case "user":
			s.emit("user", "text", text)
		case "assistant":
			s.emit("delta", "text", text+"\n\n")
		}
	}
	if m := s.mode(); m != "ask" {
		s.emit("mode", "value", m)
	}
	s.emit("idle")
	go r.flush()
	go r.poll()
	link := serverURL() + "/code/" + r.sid()
	if s.lines == nil {
		fmt.Printf("%s\n\n", fmt.Sprintf(msg("remoteOn"), s.root, link))
	} else {
		fmt.Println(green(fmt.Sprintf(msg("remoteAlso"), link)))
	}
	return true
}

// /remote: uzaktan kontrolü açar, açıksa kapatır.
func (s *session) toggleRemote() {
	if s.remote != nil && !s.remote.off.Load() {
		s.closeRemote()
		s.remote = nil
		fmt.Println(dim(msg("remoteOff")))
		return
	}
	s.remote = nil
	s.openRemote()
}

func (s *session) closeRemote() {
	if r := s.remote; r != nil && !r.off.Load() {
		r.off.Store(true)
		r.call("POST", r.sid()+"/close", map[string]string{}, nil, 5*time.Second)
	}
}
