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
	"sort"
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
	Context   int64  `json:"context"` // modelin bağlam penceresi, token
}

type session struct {
	initing  bool // proje dosyası görevi sürüyor: yalnızca okuma ve HURZEKA.md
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
	feed     *feed           // ekran akışı: uzaktan kontrol ve bilgisayardaki arayüz buradan okur
	inbox    chan answer     // dışarıdan gelen istekler (site ya da bilgisayardaki arayüz)
	asked    chan answer     // bekleyen onay sorusunun yanıtı
	lines    chan input      // terminalden okunan satırlar; ekransız uzaktan oturumda nil
	auto     atomic.Bool     // tamamen otomatik: dosya değişiklikleri ve komutlar onay sorulmadan yapılır
	edits    atomic.Bool     // dosya değişiklikleri sorulmaz, komutlar sorulur
	plan     atomic.Bool     // plan modu: yalnızca okur, hiçbir şeyi değiştirmez
	browses  int             // bu istekte tarayıcı aracının kaç kez kullanıldığı
	jobs     map[string]*job // arka planda çalışan komutlar
	jobSeq   int             // son verilen arka plan numarası
	jobNotes []string        // biten arka plan komutlarının modele verilecek haberleri
	jobWake  chan struct{}   // boştayken biten komut için döngüyü uyandırır
	undo     []checkpoint    // son isteklerin dosya değişikliklerinden önceki hâlleri
	note     string          // sonraki isteğin başına eklenecek bilgi (geri alma gibi)
	first    *answer         // oturum açılır açılmaz çalıştırılacak istek (zamanlanmış iş)
	resume   string          // sitedeki oturum kimliği: aynı klasörde sürdürülünce yazışma kaldığı yerden devam eder
	done     chan struct{}   // ekransız oturum bununla biter
	state    atomic.Value    // o an yapılan: "" boşta, think, write, call, run, ask; siteye olaylardan ayrı bildirilir
	dirty    atomic.Bool     // durum değişti, henüz bildirilmedi
	mcp      *mcpHub         // bağlı MCP sunucuları ve araçları
	web      *browser        // tarayıcı aracının açtığı pencere
	term     *term           // sitedeki yan panelin terminali
	lastIn   int64           // son adımda modele giden token sayısı
	window   int64           // modelin bağlam penceresi (sunucu bildirir); 0: bilinmiyor
	fullCode string          // son adımın hata kodu
	mendFull bool            // bağlam dolarsa kullanıcıya sormadan özetleyip yeniden dene
	fast     atomic.Bool     // hızlı mod: düşünme kapalı (think=false); site ya da /hizli ile açılır
	agent    string          // o anki ajan: kuralları, hazır komutları ve MCP sunucuları bu klasörden gelir
	pinned   bool            // ajan /ajan ile elle seçildi: otomatik seçim bu oturumda durur
	failSig  string          // üst üste aynı hatayı veren araç çağrısı
	failN    int             // kaç kez
	once     sync.Once
}

// Ekransız oturumu bitirir: uzaktan kontrol kapandıysa bekleyecek bir şey kalmaz.
func (s *session) quit() {
	s.once.Do(func() {
		s.closeBrowser()
		s.stopTerm()
		if s.done != nil {
			close(s.done)
		}
	})
	s.interrupt()
}

// Klasörün son oturumu: konuşma ve sitedeki oturum kimliği. "hurzeka -c" bununla kaldığı yerden sürer.
type saved struct {
	ID    string           `json:"id"`
	Root  string           `json:"root"`
	Msgs  []map[string]any `json:"msgs"`
	Fast  bool             `json:"fast,omitempty"`  // hızlı mod oturumla birlikte hatırlanır
	Agent string           `json:"agent,omitempty"` // seçili ajan da hatırlanır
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
	b, _ := json.Marshal(saved{ID: s.resume, Root: s.root, Msgs: s.msgs, Fast: s.fast.Load(), Agent: s.agent})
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
	s.fast.Store(v.Fast)
	if isDir(agentDir(v.Agent)) { // ajan silinmişse oturum ajansız sürer
		s.agent = v.Agent
	}
	return len(v.Msgs) > 0 || v.ID != ""
}

// Bir kullanıcı isteğinde tarayıcı aracı en çok bu kadar kullanılır.
const maxBrowses = 20

// Proje dosyası: klasörün kökündeki HURZEKA.md her istekte modele verilir (proje kuralları, komutlar, notlar).
const notesFile = "HURZEKA.md"

func (s *session) notes() string {
	// Ajanın kuralları önce gelir: proje kuralları onun üstüne biner.
	head := ""
	if r := strings.TrimSpace(agentRules(s.agent)); r != "" {
		head = "Agent \"" + s.agent + "\", as the user set it up:\n" + r + "\n\n"
	}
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
	return head + out
}

// Düşünme derinliğini değiştirir; siteye anlık durumla birlikte bildirilir, oturum sürdürülünce hatırlanır.
func (s *session) setFast(on bool) {
	s.fast.Store(on)
	s.dirty.Store(true)
	if s.nowState() == "" { // istek sürerken yazışma değişiyor; o zaman istek bitince saklanır
		s.save()
	}
	if on {
		fmt.Println(dim(msg("fast")))
	} else {
		fmt.Println(dim(msg("deep")))
	}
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
	s.dirty.Store(true)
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

// Bir istekte adım sınırı yoktur: iş bitene, kullanıcı durdurana ya da token bitene kadar sürer.
// Aynı araç çağrısı ya da aynı sonuç art arda yinelenirse döngü sayılır: önce model uyarılır, düzelmezse durur.
const maxRepeats = 8
const stuckNudge = 3  // aynı sonucun kaçıncı tekrarında "takıldın, farklı dene" dürtüsü enjekte edilir
const stuckStop = 6   // aynı sonuç bu kadar yinelenirse (dürtüye rağmen) iş durur
const maxClusters = 3 // kaç ayrı çıkmaza (farklı yol deneyip yine takılma) girildikten sonra özete geçilir
// Çıkmaza girince modele enjekte edilen düşünce kalıpları; durmak yerine önce farklı yollar denettirir.
const loopThink1 = "[Otomatik denetim] Son adımlar aynı sonucu verdi; bir çıkmazdasın. Aynı komutu/yaklaşımı yineleme. Bir an dur ve düşün: (1) hatayı ya da sonucu tekrar oku, hangi varsayımın yanlış olabilir? (2) Bu işi yapmanın denemediğin 2-3 FARKLI yolu ne olabilir? (3) En umut veren farklı yolu şimdi dene. Zaten başarısız olanı tekrarlama."
const loopThink2 = "[Otomatik denetim] Birden çok yol denedin ama hepsi aynı duvara çarpıyor. Şimdi varsayımı kökten sorgula: bu hedefe bu araçlarla ulaşmak gerçekten mümkün mü? Tümüyle farklı bir strateji varsa (başka bir kaynak, başka bir arayüz, sorunu yeniden çerçeveleme) onu dene. Yoksa 'bu yolla mümkün görünmüyor' de ve nedenini somut kanıtla açıkla."
const loopWrap = "[Otomatik denetim] Birkaç farklı yaklaşım denedin ve hepsi aynı yere tıkandı. Artık denemeyi bırak ve kullanıcıya net bir özet yaz: neyi denedin, her biri neden başarısız oldu, hedef bu yolla ulaşılabilir mi, kullanıcının vermesi gereken karar ya da seçenekler neler. Kullanıcı yanıtlayana kadar yeni komut çalıştırma."

// Yazışma bağlam penceresinin bu oranını geçince eski bölüm özetlenir.
const fullAt = 0.6

// Geçmiş bütçesi, karakter; modelin okuyabildiğinin altında kalır. HURZEKA_BUDGET ile denemelerde küçültülebilir.
var budgetFixed = false
var historyBudget = func() int {
	if n, err := strconv.Atoi(os.Getenv("HURZEKA_BUDGET")); err == nil && n >= 2000 {
		budgetFixed = true
		return n
	}
	return 180_000 // pencere bilinmeyene kadar (ilk adım, eski sunucu)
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
		var remote chan answer
		var first chan answer
		if s.first != nil {
			first = make(chan answer, 1)
			first <- *s.first
			s.first = nil
		}
		remote = s.inbox
		var text string
		var images []string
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
			case "/geri", "/undo":
				s.undoLast()
				s.save()
				continue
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
			case "/hizli", "/fast":
				s.setFast(true)
				continue
			case "/derin", "/deep":
				s.setFast(false)
				continue
			case "/remote", "/uzaktan":
				s.toggleRemote()
				continue
			}
			if low := strings.ToLower(text); low == "/ajan" || low == "/agent" || strings.HasPrefix(low, "/ajan ") || strings.HasPrefix(low, "/agent ") {
				_, rest, _ := strings.Cut(text, " ")
				s.pickAgent(strings.TrimSpace(rest))
				continue
			}
			s.autoPick(text)
			text = s.expand(text)
		case <-s.done:
			return
		case it := <-first:
			text = it.Text
			s.autoPick(text)
			fmt.Println(accent("› ") + text)
		case it := <-remote:
			if it.Type == "undo" {
				s.undoLast()
				s.save()
				continue
			}
			s.autoPick(it.Text)
			text, images = s.expand(it.Text), it.Images
			if isInit(text) {
				images = nil
			}
			if s.lines != nil {
				fmt.Print("\r")
			}
			fmt.Println(accent("› ") + text)
		}
		if woke {
			line, _, _ := strings.Cut(text, "\n")
			s.emit("notice", "text", strings.Trim(line, "[]"))
		} else if len(images) > 0 {
			s.emit("user", "text", text+"\n"+fmt.Sprintf(msg("withImages"), len(images)))
		} else if isInit(text) { // proje dosyası görevi: taramayı program yapar, kullanıcıya kısa başlık gösterilir
			s.emit("user", "text", msg("initShown"))
			text, s.initing = s.initPrompt(), true
		} else {
			s.emit("user", "text", text)
		}
		s.emit("busy")
		s.setState("think")
		s.turn(text, images)
		s.initing = false
		s.save()
		s.emit("idle")
		s.setState("")
		fmt.Println()
	}
}

// Bir kullanıcı isteği: model araç istemeyi bırakana kadar adım adım sürer.
func (s *session) turn(text string, images []string) {
	s.dropImages()
	start := len(s.msgs)
	s.browses = 0
	s.undo = append(s.undo, checkpoint{text: text, files: map[string]*string{}})
	if len(s.undo) > 20 {
		s.undo = s.undo[1:]
	}
	if s.note != "" {
		text, s.note = s.note+"\n\n"+text, ""
	}
	if len(images) > 0 {
		parts := []any{}
		for _, u := range images {
			parts = append(parts, map[string]any{"type": "image_url", "image_url": map[string]any{"url": u}})
		}
		s.msgs = append(s.msgs, map[string]any{"role": "user", "content": append(parts, map[string]any{"type": "text", "text": text})})
	} else {
		s.msgs = append(s.msgs, map[string]any{"role": "user", "content": text})
	}
	empty := 0
	ctx, cancel := context.WithCancel(context.Background())
	s.setCancel(cancel)
	s.ctx = ctx
	defer func() { s.setCancel(nil); cancel() }()
	limit := 0 // sınırsız
	if s.initing {
		limit = 16
	}
	lastSig, repeats, mended := "", 0, false
	outcomes, nudged := map[string]int{}, map[string]bool{}
	clusters, wrapped := 0, false
	for step := 0; limit == 0 || step < limit; step++ {
		if n := s.takeJobNotes(); n != "" { // bu sırada biten arka plan komutları
			last := s.msgs[len(s.msgs)-1]
			if c, ok := last["content"].(string); ok && last["role"] == "user" {
				last["content"] = c + "\n\n" + n
			} else {
				s.msgs = append(s.msgs, map[string]any{"role": "user", "content": n})
			}
		}
		s.compact(ctx)
		s.mendFull = !mended
		content, calls, status := s.step(ctx, nil)
		if status == "error" && s.fullCode == "context_full" && !mended && ctx.Err() == nil {
			// Bağlam doldu: eski bölüm özetlenir ve adım bir kez yeniden denenir.
			mended = true
			if s.summarize(ctx) {
				s.lastIn = 0
				continue
			}
			fmt.Println(red(msg("e_context_full")))
			s.emit("notice", "text", msg("e_context_full"))
		}
		if status == "" && ctx.Err() == nil && strings.TrimSpace(content) == "" && len(calls) == 0 {
			// Model hiçbir şey döndürmedi: bir kez yeniden denenir, yine boşsa kullanıcıya söylenir.
			if empty++; empty < 2 {
				continue
			}
			fmt.Println(yellow(msg("emptyAnswer")))
			s.emit("notice", "text", msg("emptyAnswer"))
			return
		}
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
		stepOut := ""
		for i, c := range calls {
			if ctx.Err() != nil {
				for _, rest := range calls[i:] {
					s.msgs = append(s.msgs, map[string]any{"role": "tool", "tool_call_id": rest.ID, "content": "Cancelled by the user."})
				}
				fmt.Println(yellow(msg("stopped")))
				s.emit("notice", "text", msg("stopped"))
				return
			}
			out := s.loopGuard(c, s.runTool(ctx, c))
			s.msgs = append(s.msgs, map[string]any{"role": "tool", "tool_call_id": c.ID, "content": out})
			stepOut += c.Name + "\n" + out + "\n"
		}
		if ctx.Err() != nil {
			fmt.Println(yellow(msg("stopped")))
			s.emit("notice", "text", msg("stopped"))
			return
		}
		sig := ""
		for _, c := range calls {
			sig += c.Name + "\x00" + c.Arguments + "\x00"
		}
		if sig == lastSig {
			if repeats++; repeats >= maxRepeats {
				fmt.Println(yellow(msg("looping")))
				s.emit("notice", "text", msg("looping"))
				return
			}
		} else {
			lastSig, repeats = sig, 0
		}
		// Sonuç tekrarı: aynı adım farklı komutlarla da olsa aynı sonucu veriyorsa ilerleme yok demektir.
		// Sayılar ve boşluklar yok sayılır, böylece yalnızca zaman damgası/pid değişen çıktılar da eşleşir.
		if osig := loopSig(stepOut); osig != "" {
			outcomes[osig]++
			n := outcomes[osig]
			switch {
			case n >= stuckStop:
				// Aynı sonucu dürtüye rağmen ısrarla yineliyor: artık dinlemiyor, durdur.
				fmt.Println(yellow(msg("stuck")))
				s.emit("notice", "text", msg("stuck"))
				return
			case n == stuckNudge && !nudged[osig]:
				// Yeni bir çıkmaz. Durmak yerine önce düşünmesini ve farklı yol denemesini iste; kademeli.
				nudged[osig] = true
				clusters++
				note := loopThink1
				if wrapped {
					// Son özeti de verdikten sonra yine tıkandı: artık durdur.
					fmt.Println(yellow(msg("stuck")))
					s.emit("notice", "text", msg("stuck"))
					return
				} else if clusters >= maxClusters {
					note, wrapped = loopWrap, true // yeterince farklı yol denendi: özetle ve kullanıcıya bırak
				} else if clusters >= 2 {
					note = loopThink2
				}
				s.msgs = append(s.msgs, map[string]any{"role": "user", "content": note})
			}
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

// Önceki isteklerdeki görselleri geçmişten çıkarır: görsel yalnızca eklendiği istekte modele gider.
func (s *session) dropImages() {
	for _, m := range s.msgs {
		parts, ok := m["content"].([]any)
		if !ok {
			continue
		}
		text := ""
		for _, p := range parts {
			if q, ok := p.(map[string]any); ok && q["type"] == "text" {
				t, _ := q["text"].(string)
				text += t
			}
		}
		m["content"] = text + "\n[an image was attached to this message; it is no longer available]"
	}
}

// Geri alma noktası: bir istekte değişen dosyaların önceki hâlleri. nil: dosya yoktu.
type checkpoint struct {
	text  string
	files map[string]*string
}

// Dosya değişmeden önce çağrılır; isteğin ilk dokunuşunda dosyanın o anki hâlini saklar.
func (s *session) keep(p string) {
	if len(s.undo) == 0 {
		return
	}
	cp := s.undo[len(s.undo)-1]
	if _, ok := cp.files[p]; ok {
		return
	}
	if st, err := os.Stat(p); err != nil {
		cp.files[p] = nil
	} else if st.Size() <= 5<<20 {
		if b, err := os.ReadFile(p); err == nil {
			v := string(b)
			cp.files[p] = &v
		}
	}
}

// Dosya değiştiren son isteği geri alır. Komutların yaptıkları geri alınmaz.
func (s *session) undoLast() {
	for len(s.undo) > 0 && len(s.undo[len(s.undo)-1].files) == 0 {
		s.undo = s.undo[:len(s.undo)-1]
	}
	if len(s.undo) == 0 {
		fmt.Println(dim(msg("undoNone")))
		s.emit("notice", "text", msg("undoNone"))
		return
	}
	cp := s.undo[len(s.undo)-1]
	s.undo = s.undo[:len(s.undo)-1]
	var names []string
	for p, old := range cp.files {
		if old == nil {
			_ = os.Remove(p)
		} else if safeWrite(p, *old) != nil {
			continue
		}
		names = append(names, s.rel(p))
	}
	sort.Strings(names)
	line, _, _ := strings.Cut(cp.text, "\n")
	if r := []rune(line); len(r) > 80 {
		line = string(r[:80]) + "…"
	}
	text := fmt.Sprintf(msg("undone"), len(names), line)
	fmt.Println(dim(text))
	s.emit("notice", "text", text)
	s.emit("result", "text", strings.Join(names, "\n"))
	s.emit("undone")
	s.note = "[The user undid the file changes of the request \"" + line + "\". These files are back to how they were before it: " + strings.Join(names, ", ") + ". Commands that were run are not undone.]"
}

// Hazır komut: /ad yazınca proje klasöründeki .hurzeka/commands/ad.md dosyasının içeriği istek olur; ardından yazılanlar sona eklenir.
func (s *session) expand(text string) string {
	if !strings.HasPrefix(text, "/") {
		return text
	}
	name, rest, _ := strings.Cut(strings.TrimPrefix(text, "/"), " ")
	if name == "" || strings.ContainsAny(name, `/\.`) {
		return text
	}
	b, err := os.ReadFile(filepath.Join(s.root, ".hurzeka", "commands", name+".md"))
	if err != nil { // projede yoksa ajanın hazır komutlarına bakılır
		if p := agentCommand(s.agent, name); p != "" {
			b, err = os.ReadFile(p)
		}
	}
	if err != nil || len(b) > 20_000 {
		return text
	}
	out := strings.TrimSpace(strings.ToValidUTF8(string(b), ""))
	if rest = strings.TrimSpace(rest); rest != "" {
		out += "\n\n" + rest
	}
	return out
}

// Bir adımın sonucunu karşılaştırılabilir bir imzaya indirger: küçük harf, sayılar atılır,
// boşluklar tek boşluğa iner, baş taraftan 300 karakter. Zaman damgası ve pid gibi değişen kısımlar elenir.
func loopSig(s string) string {
	var b strings.Builder
	sp := false
	for _, r := range strings.ToLower(s) {
		switch {
		case r >= '0' && r <= '9':
			// sayıları at
		case r == ' ' || r == '\t' || r == '\n' || r == '\r':
			if !sp {
				b.WriteByte(' ')
				sp = true
			}
		default:
			b.WriteRune(r)
			sp = false
		}
	}
	out := strings.TrimSpace(b.String())
	if len(out) > 300 {
		out = out[:300]
	}
	return out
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
	// Ölçü modelin gerçek token sayısıdır: son adımda giden token, pencerenin fullAt oranını geçince özetlenir.
	// Pencere bilinmiyorsa (ilk adım) karakter bütçesi geçerlidir.
	budget, over := historyBudget, total > historyBudget
	if s.window > 0 && !budgetFixed {
		budget = int(float64(s.window) * fullAt * 3) // kabaca 3 karakter bir token
		over = total > budget || float64(s.lastIn) > float64(s.window)*fullAt
	}
	// Mesaj sayısı da sınırlı: kısaltma sayıyı azaltmaz.
	if over || len(s.msgs) > 3000 {
		if s.summarize(ctx) {
			total, s.lastIn = size(), 0
		} else if total <= budget {
			budget = total * 7 / 10 // özet alınamadı: eski araç çıktıları kısaltılır
			s.lastIn = 0
		}
	}
	for i := 0; i < len(s.msgs)-6 && total > budget; i++ {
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

// Aynı araç, aynı argümanlarla, aynı hatayı üst üste verirse model döngüye girmiştir: sonuca bir uyarı
// eklenir, böylece ya başka bir yol dener ya da durup kullanıcıya söyler.
func (s *session) loopGuard(c call, out string) string {
	if !strings.HasPrefix(out, "Error:") {
		s.failSig, s.failN = "", 0
		return out
	}
	if sig := c.Name + "\x00" + c.Arguments + "\x00" + out; sig != s.failSig {
		s.failSig, s.failN = sig, 1
		return out
	}
	s.failN++
	if s.failN < 3 {
		return out
	}
	fmt.Println(dim("  " + msg("loopStop")))
	return out + fmt.Sprintf("\n\n[This exact call has now failed %d times in a row with the same error. Do not repeat it. "+
		"Either take a different approach, or stop and tell the user plainly what is blocking you and what they can do about it.]", s.failN)
}

// Bir model adımı: metni ekrana akıtır, araç çağrılarını döndürür.
// sub doluysa adım yardımcı araştırmacının yazışmasıyla ve sessizce yürür.
func (s *session) step(ctx context.Context, sub []map[string]any) (string, []call, string) {
	msgs, quiet := s.msgs, sub != nil
	// Proje dosyası görevinde ek araçlar ve kalıcı hafıza verilmez: başka işlerden kalan notlar dosyaya karışmasın.
	env := map[string]any{"os": osName(), "shell": shellName(), "cwd": s.root, "browser": browserPath() != "", "ssh": hasSSH(), "plan": true, "wrap": true, "quiz": true, "mode": s.mode(), "notes": s.notes(), "extra": !s.initing,
		"agent": s.agent, "agents": agentNames()}
	if quiet {
		msgs = sub
		env = map[string]any{"os": osName(), "shell": shellName(), "cwd": s.root, "sub": true, "extra": true}
	}
	ask := map[string]any{"messages": msgs, "env": env, "think": !s.fast.Load()}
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
	s.fullCode = ""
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
		if s.fullCode = code; code == "context_full" && s.mendFull && sub == nil {
			return "", nil, "error"
		}
		text := msg("e_" + code)
		if code == "" { // tanınmayan yanıt: durum kodu görünsün
			text += fmt.Sprintf(" (HTTP %d)", r.StatusCode)
		}
		fmt.Println(red(text))
		s.emit("notice", "text", text)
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
			if s.fullCode = e.Code; e.Code == "context_full" && s.mendFull && sub == nil {
				break
			}
			defer fmt.Println(red(msg("e_" + e.Code)))
			s.emit("notice", "text", msg("e_"+e.Code))
		case "usage":
			if sub == nil {
				s.lastIn = e.TokensIn
				if e.Context > 0 {
					s.window = e.Context
				}
				if n, err := strconv.ParseInt(os.Getenv("HURZEKA_WINDOW"), 10, 64); err == nil && n > 0 {
					s.window = n // denemelerde pencere küçültülür
				}
			}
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
