package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type call struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Arguments string `json:"arguments"`
}

type event struct {
	Type      string `json:"type"`
	Text      string `json:"text"`
	Code      string `json:"code"`
	Calls     []call `json:"calls"`
	TokensIn  int64  `json:"tokens_in"`
	TokensOut int64  `json:"tokens_out"`
	Balance   *int64 `json:"balance"`
}

type session struct {
	cfg      config
	root     string
	in       *bufio.Reader
	always   map[string]bool
	oneShot  bool
	msgs     []map[string]any
	mu       sync.Mutex
	cancel   context.CancelFunc
	ctx      context.Context
	remote   *remote
	lines    chan input        // terminalden okunan satırlar; ekransız uzaktan oturumda nil
	auto     atomic.Bool       // tamamen otomatik: dosya değişiklikleri ve komutlar onay sorulmadan yapılır
	edits    atomic.Bool       // dosya değişiklikleri sorulmaz, komutlar sorulur
	plan     atomic.Bool       // plan modu: yalnızca okur, hiçbir şeyi değiştirmez
	browses  int               // bu istekte tarayıcı aracının kaç kez kullanıldığı
	jobs     map[string]*job   // arka planda çalışan komutlar
	jobSeq   int               // son verilen arka plan numarası
	jobNotes []string          // biten arka plan komutlarının modele verilecek haberleri
	jobWake  chan struct{}     // boştayken biten komut için döngüyü uyandırır
	sub      *[]map[string]any // yardımcı araştırmacının yazışması; doluysa adımlar onunla ve sessizce yürür
	resume   string            // sitedeki oturum kimliği: aynı klasörde sürdürülünce yazışma kaldığı yerden devam eder
	done     chan struct{}     // ekransız oturum bununla biter
	state    atomic.Value      // o an yapılan: "" boşta, think, write, call, run, ask; siteye olaylardan ayrı bildirilir
	dirty    atomic.Bool       // durum değişti, henüz bildirilmedi
	mcp      *mcpHub           // bağlı MCP sunucuları ve araçları
	web      *browser          // tarayıcı aracının açtığı pencere
	once     sync.Once
}

// Ekransız oturumu bitirir: uzaktan kontrol kapandıysa bekleyecek bir şey kalmaz.
func (s *session) quit() {
	s.once.Do(func() {
		s.closeBrowser()
		if s.done != nil {
			close(s.done)
		}
	})
	s.interrupt()
}

// Klasörün son oturumu: konuşma ve sitedeki oturum kimliği. "hurzeka -c" bununla kaldığı yerden sürer.
type saved struct {
	ID   string           `json:"id"`
	Root string           `json:"root"`
	Msgs []map[string]any `json:"msgs"`
}

func statePath(root string) string {
	h := sha256.Sum256([]byte(root))
	return filepath.Join(filepath.Dir(configPath()), "sessions", hex.EncodeToString(h[:8])+".json")
}

func (s *session) save() {
	if s.oneShot || (len(s.msgs) == 0 && s.resume == "") {
		return
	}
	p := statePath(s.root)
	if os.MkdirAll(filepath.Dir(p), 0o700) != nil {
		return
	}
	s.mu.Lock()
	b, _ := json.Marshal(saved{ID: s.resume, Root: s.root, Msgs: s.msgs})
	s.mu.Unlock()
	_ = os.WriteFile(p, b, 0o600)
}

// Klasörün saklanan oturumunu yükler; yoksa false. only verilirse yalnızca o kimlikteki oturum yüklenir.
func (s *session) load(only string) bool {
	var v saved
	b, err := os.ReadFile(statePath(s.root))
	if err != nil || json.Unmarshal(b, &v) != nil || (only != "" && v.ID != only) {
		return false
	}
	s.msgs, s.resume = v.Msgs, v.ID
	return len(v.Msgs) > 0 || v.ID != ""
}

// Bir kullanıcı isteğinde tarayıcı aracı en çok bu kadar kullanılır.
const maxBrowses = 20

// Proje dosyası: klasörün kökündeki HURZEKA.md her istekte modele verilir (proje kuralları, komutlar, notlar).
const notesFile = "HURZEKA.md"

func (s *session) notes() string {
	b, _ := os.ReadFile(filepath.Join(s.root, notesFile))
	if len(b) > 24_000 {
		b = b[:24_000]
	}
	out := strings.ToValidUTF8(string(b), "")
	// Alt klasörlerdeki projeler: kendi HURZEKA.md dosyası olan klasörlerin adları da verilir, model gerekeni kendisi okur.
	var subs []string
	if list, err := os.ReadDir(s.root); err == nil {
		for _, e := range list {
			if len(subs) == 40 {
				break
			}
			if e.IsDir() && !strings.HasPrefix(e.Name(), ".") {
				if _, err := os.Stat(filepath.Join(s.root, e.Name(), notesFile)); err == nil {
					subs = append(subs, e.Name()+"/")
				}
			}
		}
	}
	if len(subs) > 0 {
		out += "\n\nProjects in subfolders that have their own " + notesFile + ": " + strings.Join(subs, ", ")
	}
	return out
}

// Onay modunu değiştirir ve siteye bildirir.
func (s *session) setAuto(on bool) {
	if on {
		s.setMode("auto")
	} else {
		s.setMode("ask")
	}
}

// Onay modu: ask (her şey sorulur), edits (dosya değişiklikleri sorulmaz), plan (yalnızca okur), auto (hiçbir şey sorulmaz).
func (s *session) setMode(value string) {
	text := msg("autoOff")
	switch value {
	case "auto":
		text = msg("autoOn")
	case "edits":
		text = msg("editsOn")
	case "plan":
		text = msg("planOn")
	default:
		value = "ask"
	}
	s.auto.Store(value == "auto")
	s.edits.Store(value == "edits")
	s.plan.Store(value == "plan")
	fmt.Println(yellow(text))
	s.emit("mode", "value", value)
}

func (s *session) mode() string {
	switch {
	case s.auto.Load():
		return "auto"
	case s.edits.Load():
		return "edits"
	case s.plan.Load():
		return "plan"
	}
	return "ask"
}

type input struct {
	text string
	err  error
}

// Terminali tek yerden okur: istek de onay da buradan beklenir, böylece aynı anda siteden geleni de dinlemek mümkün olur.
func (s *session) readInput() {
	for {
		t, err := s.readLine()
		s.lines <- input{t, err}
		if err != nil {
			return
		}
	}
}

const maxSteps = 60

// Geçmiş bütçesi, karakter; modelin okuyabildiğinin altında kalır. HURZEKA_BUDGET ile denemelerde küçültülebilir.
var historyBudget = func() int {
	if n, err := strconv.Atoi(os.Getenv("HURZEKA_BUDGET")); err == nil && n >= 2000 {
		return n
	}
	return 180_000
}()

func (s *session) setCancel(f context.CancelFunc) {
	s.mu.Lock()
	s.cancel = f
	s.mu.Unlock()
}

// Ctrl+C: yanıt sürüyorsa onu durdurur, sürmüyorsa false döner.
func (s *session) interrupt() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.cancel == nil {
		return false
	}
	s.cancel()
	return true
}

func (s *session) readLine() (string, error) {
	if line, err, ok := consoleLine(); ok {
		return strings.TrimRight(line, "\r\n"), err
	}
	line, err := s.in.ReadString('\n')
	if err != nil && line == "" {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

// Oturum döngüsü: istek terminalden ya da, uzaktan kontrol açıksa, siteden gelir.
func (s *session) repl() {
	s.startMCP()
	defer s.closeMCP()
	defer s.stopJobs()
	if s.lines != nil {
		fmt.Printf("%s\n\n", fmt.Sprintf(msg("banner"), version, s.cfg.Name, s.root))
	}
	for {
		if s.lines != nil {
			fmt.Print(accent("› "))
		}
		var remote chan string
		if s.remote != nil {
			remote = s.remote.msgs
		}
		var text string
		woke := false
		select {
		case <-s.jobWake: // arka plandaki komut bitti: model sonucu görüp sürdürsün
			if text = s.takeJobNotes(); text == "" {
				continue
			}
			woke = true
			fmt.Println("\r" + dim(text))
		case l := <-s.lines:
			if l.err != nil {
				fmt.Println()
				return
			}
			text = l.text
			for strings.HasSuffix(text, "\\") {
				fmt.Print(dim("  "))
				more := <-s.lines
				if more.err != nil {
					break
				}
				text = strings.TrimSuffix(text, "\\") + "\n" + more.text
			}
			text = strings.TrimSpace(text)
			switch strings.ToLower(text) {
			case "":
				continue
			case "/cikis", "/çıkış", "/exit", "/quit":
				return
			case "/yardim", "/yardım", "/help":
				fmt.Println(msg("commands"))
				continue
			case "/init", "/proje": // proje dosyasını modele yazdırır
				text = msg("initPrompt")
			case "/temizle", "/clear":
				s.msgs = nil
				s.save()
				fmt.Println(dim(msg("cleared")))
				s.emit("notice", "text", msg("cleared"))
				continue
			case "/mcp":
				fmt.Println(s.mcpStatus())
				continue
			case "/otomatik", "/auto":
				s.setAuto(!s.auto.Load())
				continue
			case "/plan":
				if s.plan.Load() {
					s.setMode("ask")
				} else {
					s.setMode("plan")
				}
				continue
			case "/duzenle", "/edits":
				if s.edits.Load() {
					s.setMode("ask")
				} else {
					s.setMode("edits")
				}
				continue
			case "/remote", "/uzaktan":
				s.toggleRemote()
				continue
			}
		case <-s.done:
			return
		case text = <-remote:
			if s.lines != nil {
				fmt.Print("\r")
			}
			fmt.Println(accent("› ") + text)
		}
		if woke {
			line, _, _ := strings.Cut(text, "\n")
			s.emit("notice", "text", strings.Trim(line, "[]"))
		} else {
			s.emit("user", "text", text)
		}
		s.emit("busy")
		s.setState("think")
		s.turn(text)
		s.save()
		s.emit("idle")
		s.setState("")
		fmt.Println()
	}
}

// Bir kullanıcı isteği: model araç istemeyi bırakana kadar adım adım sürer.
func (s *session) turn(text string) {
	start := len(s.msgs)
	s.browses = 0
	s.msgs = append(s.msgs, map[string]any{"role": "user", "content": text})
	ctx, cancel := context.WithCancel(context.Background())
	s.setCancel(cancel)
	s.ctx = ctx
	defer func() { s.setCancel(nil); cancel() }()
	for step := 0; step < maxSteps; step++ {
		if n := s.takeJobNotes(); n != "" { // bu sırada biten arka plan komutları
			if last := s.msgs[len(s.msgs)-1]; last["role"] == "user" {
				last["content"] = last["content"].(string) + "\n\n" + n
			} else {
				s.msgs = append(s.msgs, map[string]any{"role": "user", "content": n})
			}
		}
		s.compact(ctx)
		content, calls, status := s.step(ctx)
		if ctx.Err() != nil {
			fmt.Println("\n" + yellow(msg("stopped")))
			s.emit("notice", "text", msg("stopped"))
			s.settle(content, nil)
			return
		}
		switch status {
		case "blocked":
			fmt.Println(yellow(msg("blocked")))
			s.emit("notice", "text", msg("blocked"))
			s.msgs = s.msgs[:start]
			return
		case "error":
			if s.msgs[len(s.msgs)-1]["role"] == "user" {
				s.msgs = s.msgs[:len(s.msgs)-1]
			}
			if s.oneShot {
				os.Exit(1)
			}
			return
		}
		one := map[string]any{"role": "assistant", "content": content}
		if len(calls) > 0 {
			list := []map[string]any{}
			for _, c := range calls {
				list = append(list, map[string]any{"id": c.ID, "type": "function", "function": map[string]string{"name": c.Name, "arguments": c.Arguments}})
			}
			one["tool_calls"] = list
		}
		s.msgs = append(s.msgs, one)
		if len(calls) == 0 {
			return
		}
		for i, c := range calls {
			if ctx.Err() != nil {
				for _, rest := range calls[i:] {
					s.msgs = append(s.msgs, map[string]any{"role": "tool", "tool_call_id": rest.ID, "content": "Cancelled by the user."})
				}
				fmt.Println(yellow(msg("stopped")))
				s.emit("notice", "text", msg("stopped"))
				return
			}
			s.msgs = append(s.msgs, map[string]any{"role": "tool", "tool_call_id": c.ID, "content": s.runTool(ctx, c)})
		}
		if ctx.Err() != nil {
			fmt.Println(yellow(msg("stopped")))
			s.emit("notice", "text", msg("stopped"))
			return
		}
	}
	fmt.Println(yellow(msg("steps")))
	s.emit("notice", "text", msg("steps"))
}

// Yarıda kesilen yanıtı geçmişe yazar ki sonraki istek tutarlı başlasın.
func (s *session) settle(content string, _ []call) {
	if strings.TrimSpace(content) != "" {
		s.msgs = append(s.msgs, map[string]any{"role": "assistant", "content": content})
	} else if s.msgs[len(s.msgs)-1]["role"] == "user" {
		s.msgs = s.msgs[:len(s.msgs)-1]
	}
}

// Geçmiş büyüyünce en eski araç çıktılarını kısaltır; son mesajlara dokunmaz.
func (s *session) compact(ctx context.Context) {
	size := func() int {
		n := 0
		for _, m := range s.msgs {
			c, _ := m["content"].(string)
			n += len(c)
			if t, ok := m["tool_calls"].([]map[string]any); ok {
				for _, x := range t {
					n += len(x["function"].(map[string]string)["arguments"])
				}
			}
		}
		return n
	}
	total, cut := size(), false
	if total > historyBudget && s.summarize(ctx) {
		total = size()
	}
	for i := 0; i < len(s.msgs)-6 && total > historyBudget; i++ {
		m := s.msgs[i]
		c, _ := m["content"].(string)
		if m["role"] == "tool" && len(c) > 300 {
			m["content"] = c[:200] + "\n[older output shortened]"
			total -= len(c) - 230
			cut = true
		}
		if t, ok := m["tool_calls"].([]map[string]any); ok {
			for _, x := range t {
				f := x["function"].(map[string]string)
				if len(f["arguments"]) > 2000 && f["name"] != "run_command" {
					var a map[string]any
					if json.Unmarshal([]byte(f["arguments"]), &a) == nil {
						before := len(f["arguments"])
						for _, k := range []string{"content", "old", "new"} {
							if v, ok := a[k].(string); ok && len(v) > 300 {
								a[k] = v[:200] + "\n[shortened]"
							}
						}
						b, _ := json.Marshal(a)
						f["arguments"] = string(b)
						total -= before - len(b)
						cut = true
					}
				}
			}
		}
	}
	if cut {
		fmt.Println(dim(msg("trimmed")))
	}
}

// Bir model adımı: metni ekrana akıtır, araç çağrılarını döndürür.
func (s *session) step(ctx context.Context) (string, []call, string) {
	msgs, quiet := s.msgs, s.sub != nil
	env := map[string]any{"os": osName(), "shell": shellName(), "cwd": s.root, "browser": browserPath() != "", "ssh": hasSSH(), "plan": true, "mode": s.mode(), "notes": s.notes(), "extra": true}
	if quiet {
		msgs = *s.sub
		env = map[string]any{"os": osName(), "shell": shellName(), "cwd": s.root, "sub": true, "extra": true}
	}
	ask := map[string]any{"messages": msgs, "env": env}
	if !quiet && s.mcp != nil && len(s.mcp.defs) > 0 {
		ask["tools"] = s.mcp.defs
	}
	body, _ := json.Marshal(ask)
	req, _ := http.NewRequestWithContext(ctx, "POST", serverURL()+"/api/code/chat", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.cfg.Token)
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	req.Header.Set("Accept-Encoding", "identity") // sıkıştırılan akış yolda biriktirilir, uzun sessizlikte bağlantı kesilir
	s.setState("think")                           // ilk parça gelene kadar da model çalışıyor
	r, err := client.Do(req)
	if err != nil {
		if ctx.Err() == nil {
			fmt.Println(red(msg("e_")) + " " + dim(err.Error()))
			s.emit("notice", "text", msg("e_")+" "+err.Error())
		}
		return "", nil, "error"
	}
	defer r.Body.Close()
	began := time.Now()
	if r.StatusCode != 200 {
		raw, _ := io.ReadAll(io.LimitReader(r.Body, 1<<16))
		var e struct {
			Detail any `json:"detail"`
		}
		_ = json.Unmarshal(raw, &e)
		code, _ := e.Detail.(string)
		fmt.Println(red(msg("e_" + code)))
		s.emit("notice", "text", msg("e_"+code))
		return "", nil, "error"
	}
	var content strings.Builder
	var calls []call
	status, thinking, wrote := "", false, false
	sc := bufio.NewScanner(r.Body)
	sc.Buffer(make([]byte, 1<<16), 8<<20)
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data: ") {
			continue
		}
		var e event
		if json.Unmarshal([]byte(line[6:]), &e) != nil {
			continue
		}
		switch e.Type {
		case "calling":
			s.setState("call")
		case "think":
			s.setState("think")
			if !thinking && !wrote && !quiet {
				fmt.Print(dim(msg("thinking")))
				s.emit("think")
				thinking = true
			}
		case "delta":
			if thinking {
				clearLine()
				thinking = false
			}
			text := e.Text
			if !wrote {
				text = strings.TrimLeft(text, "\n")
			}
			if text != "" {
				s.setState("write")
				wrote = true
				content.WriteString(text)
				if !quiet {
					fmt.Print(text)
					s.emit("delta", "text", text)
				}
			}
		case "tool_calls":
			calls = e.Calls
		case "length":
			defer fmt.Println(yellow(msg("cut")))
			s.emit("notice", "text", msg("cut"))
		case "blocked":
			status = "blocked"
		case "error":
			status = "error"
			defer fmt.Println(red(msg("e_" + e.Code)))
			s.emit("notice", "text", msg("e_"+e.Code))
		case "usage":
			if quiet {
				s.emitEvent(map[string]any{"type": "usage", "in": e.TokensIn, "out": e.TokensOut})
				break
			}
			if s.oneShot {
				break
			}
			note := fmt.Sprintf(msg("tokens"), thousands(e.TokensIn+e.TokensOut))
			if e.Balance != nil {
				note += ", " + fmt.Sprintf(msg("balance"), thousands(*e.Balance))
			}
			defer fmt.Println(dim("  " + note))
			s.emit("notice", "text", note)
			s.emitEvent(map[string]any{"type": "usage", "in": e.TokensIn, "out": e.TokensOut})
		}
	}
	if thinking {
		clearLine()
	}
	if wrote && !quiet {
		fmt.Println()
	}
	if status == "" && sc.Err() != nil && ctx.Err() == nil {
		// Nedeni görünsün: kaçıncı saniyede, hangi hatayla kesildi.
		why := fmt.Sprintf("%s (%d sn)", sc.Err(), int(time.Since(began).Seconds()))
		fmt.Println(red(msg("e_")) + " " + dim(why))
		s.emit("notice", "text", msg("e_")+" "+why)
		status = "error"
	}
	return content.String(), calls, status
}

// "düşünüyor…" satırını siler; renk desteklemeyen çıktıda alt satıra geçer.
func clearLine() {
	if colors {
		fmt.Print("\r\x1b[K")
	} else {
		fmt.Println()
	}
}
