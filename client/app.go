package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"runtime"
	"runtime/debug"
	"sort"
	"strings"
	"sync"
	"time"
)

// Bilgisayarla birlikte başlayınca pencere gizli açılır (Windows'ta bildirim alanında, Linux'ta simge durumunda).
var startHidden bool

// Siteden uygulamaya gelen istek.
type hostItem struct {
	Type      string   `json:"type"`
	Sid       string   `json:"sid"`
	Cwd       string   `json:"cwd"`
	Autostart *bool    `json:"autostart"`
	Name      string   `json:"name"`
	Remove    bool     `json:"remove"`
	Conf      *mcpConf `json:"conf"`
	URL       string   `json:"url"`
	Sha256    string   `json:"sha256"`
	Args      []string `json:"args"`
	Text      string   `json:"text"`
	Mode      string   `json:"mode"`
}

// Her projede geçerli MCP dosyasındaki sunucu adları: sitedeki market hangilerinin kurulu olduğunu bundan bilir.
func mcpNames() []string {
	f, _ := readMCP(mcpGlobalPath())
	names := []string{}
	for k := range f.Servers {
		names = append(names, k)
	}
	sort.Strings(names)
	if len(names) > 200 {
		names = names[:200]
	}
	return names
}

// Marketteki sunucuların çoğu npx (Node.js) ya da uvx (uv) ile çalışır: hangisi kuruluysa bildirilir.
func runners() []string {
	out := []string{}
	for _, n := range []string{"npx", "uvx"} {
		if _, err := exec.LookPath(n); err == nil {
			out = append(out, n)
		}
	}
	return out
}

var mcpFileMu sync.Mutex

// Marketten gelen sunucu tanımını her projede geçerli MCP dosyasına yazar ya da oradan siler.
// Tanım sunucudaki katalogdan gelir; yeni açılan oturumlar bu sunucuya bağlanır.
func mcpInstall(it hostItem) {
	name := mcpClean.ReplaceAllString(it.Name, "_")
	if name == "" || (!it.Remove && it.Conf == nil) {
		return
	}
	mcpFileMu.Lock()
	defer mcpFileMu.Unlock()
	p := mcpGlobalPath()
	f, _ := readMCP(p)
	if f.Servers == nil {
		f.Servers = map[string]mcpConf{}
	}
	if it.Remove {
		delete(f.Servers, name)
	} else {
		f.Servers[name] = *it.Conf
	}
	b, _ := json.MarshalIndent(f, "", "  ")
	_ = os.MkdirAll(filepath.Dir(p), 0o700)
	if err := os.WriteFile(p, append(b, '\n'), 0o600); err != nil {
		fmt.Fprintln(os.Stderr, "mcp.json yazılamadı:", err)
	}
}

var safeName = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// "Diğer uygulamalar": dosyayı indirir, yayımlanan SHA-256 özetiyle doğrular ve kurulumunu başlatır.
// Kullanıcı bu bilgisayarda onay vermeden hiçbir şey indirilmez.
func appInstall(it hostItem) {
	if !strings.HasPrefix(it.URL, "https://") || len(it.Sha256) != 64 {
		return
	}
	if !askYesNo(fmt.Sprintf(msg("appAsk"), it.Name, it.URL)) {
		return
	}
	file := safeName.ReplaceAllString(path.Base(strings.SplitN(it.URL, "?", 2)[0]), "_")
	if file == "" || file == "." || file == "_" {
		file = "kurulum"
	}
	dir := filepath.Join(filepath.Dir(configPath()), "indirilen")
	_ = os.MkdirAll(dir, 0o700)
	target := filepath.Join(dir, file)
	err := func() error {
		c := &http.Client{Timeout: 30 * time.Minute}
		r, err := c.Get(it.URL)
		if err != nil {
			return err
		}
		defer r.Body.Close()
		if r.StatusCode != 200 {
			return fmt.Errorf("HTTP %d", r.StatusCode)
		}
		out, err := os.OpenFile(target+".indirilen", os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
		if err != nil {
			return err
		}
		sum := sha256.New()
		_, err = io.Copy(io.MultiWriter(out, sum), io.LimitReader(r.Body, 4<<30))
		if e := out.Close(); err == nil {
			err = e
		}
		if err != nil {
			return err
		}
		if hex.EncodeToString(sum.Sum(nil)) != strings.ToLower(it.Sha256) {
			_ = os.Remove(target + ".indirilen")
			return errBadSum
		}
		return os.Rename(target+".indirilen", target)
	}()
	if err == errBadSum {
		notify(fmt.Sprintf(msg("appBad"), it.Name))
		return
	}
	if err != nil {
		notify(fmt.Sprintf(msg("appFail"), it.Name, err))
		return
	}
	started, err := runInstaller(target, it.Args)
	switch {
	case err != nil:
		notify(fmt.Sprintf(msg("appFail"), it.Name, err))
	case started:
		fmt.Println("kurulum başlatıldı:", target)
	default:
		notify(fmt.Sprintf(msg("appSaved"), it.Name, target))
	}
}

var errBadSum = errors.New("sha256")

// Derlemede -X main.gui=1 verilirse program konsolsuz, pencereli uygulama olarak çalışır.
var gui string

// Pencereli uygulama: sitedeki Code sekmesini kendi penceresinde açar ve bu bilgisayarı siteye bağlar.
// Oturumlar siteden başlatılır: klasör bu bilgisayarda seçilir, dosyalar ve komutlar burada çalışır.
type host struct {
	id   string
	cfg  config
	mu   sync.Mutex
	live map[string]*session // klasör -> açık oturum
	// Sunucu kipi (hurzeka server): pencere yok, klasör siteden yazılır.
	headless bool
	auto     bool   // oturumlar tamamen otomatik modda başlar
	home     string // klasör verilmezse oturumun açılacağı yer
	failed   string // siteye bildirilecek son hata (klasör yok gibi)
}

// Yeni oturumların açılacağı çalışma klasörü. Bir kez seçilir; kullanıcı siteden "başka klasör" demedikçe
// bütün yeni oturumlar orada açılır, yeni projeler de onun altına kurulur.
func (h *host) dir() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.cfg.Dir
}

func (h *host) setDir(dir string) {
	h.mu.Lock()
	h.cfg.Dir = dir
	c := h.cfg
	h.mu.Unlock()
	if err := saveConfig(c); err != nil {
		fmt.Fprintln(os.Stderr, "çalışma klasörü kaydedilemedi:", err)
	}
}

func (h *host) setErr(text string) {
	h.mu.Lock()
	h.failed = text
	h.mu.Unlock()
}

func (h *host) takeErr() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	t := h.failed
	h.failed = ""
	return t
}

func runApp() {
	if gui != "" {
		logTo(filepath.Join(filepath.Dir(configPath()), "uygulama.log"))
	}
	fmt.Println("Hürzeka Code", version, time.Now().Format(time.RFC3339))
	// Aynı anda tek uygulama: ikincisi yalnızca uyarır.
	lock, err := net.Listen("tcp", "127.0.0.1:47613")
	for i := 0; err != nil && i < 50 && len(os.Args) > 1 && os.Args[len(os.Args)-1] == "--updated"; i++ {
		time.Sleep(200 * time.Millisecond) // güncellemeden sonra: eski kopyanın kapanması beklenir
		lock, err = net.Listen("tcp", "127.0.0.1:47613")
	}
	if err != nil {
		// Uygulama zaten açık: penceresi öne getirilir (bildirim alanına gizlenmiş olabilir).
		if c, err := net.DialTimeout("tcp", "127.0.0.1:47613", 2*time.Second); err == nil {
			_, _ = c.Write([]byte("show\n"))
			_ = c.Close()
		} else {
			notify(msg("appRunning"))
		}
		return
	}
	defer lock.Close()
	go func() {
		for {
			c, err := lock.Accept()
			if err != nil {
				return
			}
			_ = c.Close()
			showWindow()
		}
	}()
	for _, a := range os.Args[1:] {
		if a == "--tray" { // bilgisayarla birlikte başladı: pencere gizli açılır
			startHidden = true
		}
	}
	h := &host{cfg: loadConfig(), live: map[string]*session{}}
	theHost = h
	if l, err := startLocal(h); err != nil { // bilgisayardaki arayüzün bağlanacağı yerel sunucu
		fmt.Fprintln(os.Stderr, "yerel sunucu açılamadı:", err)
	} else {
		defer l.close()
	}
	go watchUpdates()
	if haveUI { // programın kendi penceresi: siteye bağlı tarayıcı bileşeni kullanılmaz
		runUI(h)
		return
	}
	// Pencere önce açılış ekranını gösterir; bu sırada gidilecek adres belirlenir.
	openWindow(func() string {
		if h.cfg.Token != "" {
			// Kayıtlı bağlantı: pencere tek kullanımlık biletle açılır, site yeniden giriş istemez.
			var out struct {
				URL string `json:"url"`
			}
			st, _, err := post("/api/code/agent/window", h.cfg.Token, map[string]string{}, &out)
			if st == 401 || st == 403 { // bağlantı siteden kaldırılmış: yeniden bağlanılır
				_ = os.Remove(configPath())
				h.cfg = config{Server: serverURL()}
			} else {
				go h.poll()
				if err != nil || st != 200 || out.URL == "" {
					return serverURL() + "/sohbet#code"
				}
				return serverURL() + out.URL
			}
		}
		// İlk açılış: bağlanma onayı uygulamanın kendi penceresinde verilir; üye orada siteye de girmiş olur.
		d, err := deviceStart()
		if err != nil {
			notify(err.Error())
			os.Exit(1)
		}
		go func() {
			c, err := deviceWait(d, nil)
			if err != nil {
				notify(err.Error())
				os.Exit(1)
			}
			h.cfg = c
			h.poll()
		}()
		return d.URL
	})
	if h.cfg.Token != "" {
		(&remote{token: h.cfg.Token}).call("POST", "host", map[string]any{"id": h.id, "close": true}, nil, 5*time.Second)
	}
	h.mu.Lock()
	for _, s := range h.live {
		s.closeRemote()
	}
	h.mu.Unlock()
}

var theHost *host

// Programın kendi penceresi varsa, pencereyi öne getiren kanca; ikinci kez çalıştırıldığında kullanılır.
var raiseUI func()

// Açık oturumların uzaktan bağlantısını kapatır (uygulama kapanırken ya da güncellenirken).
func (h *host) stopAll() {
	if h.cfg.Token != "" {
		(&remote{token: h.cfg.Token}).call("POST", "host", map[string]any{"id": h.id, "close": true}, nil, 5*time.Second)
	}
	h.mu.Lock()
	for _, s := range h.live {
		s.closeRemote()
	}
	h.mu.Unlock()
}

// Siteden gelen istekleri bekler: yeni oturum (klasör seçtirilir) ya da saklanan oturumu sürdürme.
func (h *host) poll() {
	name, _ := os.Hostname()
	r := &remote{token: h.cfg.Token}
	id := ""
	for {
		var out struct {
			ID    string     `json:"id"`
			Items []hostItem `json:"items"`
		}
		body := map[string]any{"id": id, "name": name, "os": osName(), "version": version, "mcp": mcpNames(), "has": runners(), "headless": h.headless, "home": h.home, "dir": h.dir(), "auto": h.auto, "error": h.takeErr()}
		if on, ok := autostartGet(); ok {
			body["autostart"] = on
		}
		st := r.call("POST", "host", body, &out, 40*time.Second)
		if st == 401 || st == 403 {
			_ = os.Remove(configPath())
			notify(msg("remoteGone"))
			os.Exit(1)
		}
		if st != 200 {
			time.Sleep(3 * time.Second)
			continue
		}
		id = out.ID
		h.id = id
		for _, it := range out.Items {
			switch it.Type {
			case "start", "pick":
				ask := it.Type == "pick"
				go func() {
					defer crashed()
					if h.headless {
						h.start(h.home, "", nil, "")
						return
					}
					dir := h.dir()
					if ask || !isDir(dir) { // ilk oturum ya da kullanıcı başka klasör istedi
						dir = pickFolder(msg("pickTitle"), dir)
						if dir == "" {
							return
						}
						h.setDir(dir)
					}
					h.start(dir, "", nil, "")
				}()
			case "resume":
				go func() {
					defer crashed()
					h.start(it.Cwd, it.Sid, nil, "")
				}()
			case "run": // zamanlanmış iş: klasörde oturum açar (açıksa onu kullanır) ve isteği çalıştırır
				go func() {
					defer crashed()
					h.start(it.Cwd, "", &answer{Type: "message", Text: it.Text}, it.Mode)
				}()
			case "open":
				if h.headless { // ekransız sunucuda açılacak pencere yok
					break
				}
				go func() {
					defer crashed()
					openIn(it.Cwd, it.Name)
				}()
			case "config":
				if it.Autostart != nil {
					if err := autostartSet(*it.Autostart); err != nil {
						fmt.Fprintln(os.Stderr, "otomatik başlatma:", err)
					}
				}
			case "mcp":
				mcpInstall(it)
			case "update":
				go func() {
					defer crashed()
					selfUpdate(h.stopAll)
				}()
			case "app":
				go func() {
					defer crashed()
					appInstall(it)
				}()
			}
		}
	}
}

// Oturumun klasörünü bu bilgisayarda açar: dosya gezgini, terminal ya da kod düzenleyici (VS Code).
// Yalnızca var olan bir klasör ve bu üç sabit program kabul edilir.
func openIn(dir, with string) {
	if st, err := os.Stat(dir); err != nil || !st.IsDir() {
		notify(fmt.Sprintf(msg("noFolder"), dir))
		return
	}
	var c *exec.Cmd
	win := runtime.GOOS == "windows"
	switch with {
	case "editor":
		p, err := exec.LookPath("code")
		if err != nil {
			notify(msg("noEditor"))
			return
		}
		if win { // code.cmd bir toplu iş dosyasıdır
			c = exec.Command("cmd", "/c", p, dir)
		} else {
			c = exec.Command(p, dir)
		}
	case "terminal":
		if win {
			if p, err := exec.LookPath("wt.exe"); err == nil {
				c = exec.Command(p, "-d", dir)
			} else {
				c = exec.Command("cmd", "/c", "start", "powershell", "-NoExit")
			}
		} else if p, err := exec.LookPath("x-terminal-emulator"); err == nil {
			c = exec.Command(p)
		} else if p, err := exec.LookPath("gnome-terminal"); err == nil {
			c = exec.Command(p)
		} else {
			notify(msg("noTerminal"))
			return
		}
	default:
		if win {
			c = exec.Command("explorer.exe", dir)
		} else {
			c = exec.Command("xdg-open", dir)
		}
	}
	c.Dir = dir
	if err := c.Start(); err != nil {
		notify(err.Error())
		return
	}
	go func() { _ = c.Wait() }()
}

func (h *host) start(root, sid string, first *answer, mode string) {
	if strings.HasPrefix(root, "~/") || root == "~" {
		if home, err := os.UserHomeDir(); err == nil {
			root = filepath.Join(home, strings.TrimPrefix(root, "~"))
		}
	}
	if r, err := filepath.EvalSymlinks(root); err == nil {
		root = r
	}
	if st, err := os.Stat(root); err != nil || !st.IsDir() {
		h.setErr(fmt.Sprintf(msg("noFolder"), root))
		notify(fmt.Sprintf(msg("noFolder"), root))
		return
	}
	s := &session{cfg: h.cfg, root: root, feed: newFeed(), inbox: make(chan answer, 20), asked: make(chan answer, 20), always: map[string]bool{}, done: make(chan struct{}), jobWake: make(chan struct{}, 1)}
	h.mu.Lock()
	if old := h.live[root]; old != nil { // bu klasörde açık oturum var
		h.mu.Unlock()
		if first != nil && old.inbox != nil { // klasörde oturum zaten açık: istek ona gider
			select {
			case old.inbox <- *first:
			default:
			}
		}
		return
	}
	h.live[root] = s
	h.mu.Unlock()
	defer func() {
		h.mu.Lock()
		delete(h.live, root)
		h.mu.Unlock()
	}()
	if sid != "" {
		s.load(sid)
		s.resume = sid
	}
	if !s.openRemote() {
		return
	}
	s.first = first
	if mode == "" && h.auto {
		mode = "auto"
	}
	if mode == "edits" || mode == "auto" || mode == "plan" {
		s.setMode(mode)
	}
	s.repl()
	s.closeBrowser()
	s.closeRemote()
}

type device struct {
	DeviceCode string `json:"device_code"`
	UserCode   string `json:"user_code"`
	URL        string `json:"url"`
	Interval   int    `json:"interval"`
}

func deviceStart() (device, error) {
	host, _ := os.Hostname()
	var d device
	st, code, err := post("/api/code/device", "", map[string]string{"name": host + " (" + osName() + ")"}, &d)
	if err != nil {
		return d, err
	}
	if st != 200 {
		return d, errors.New(msg("e_" + code))
	}
	return d, nil
}

// Üye sitede onaylayana kadar bekler; tick her denemede çağrılır.
func deviceWait(d device, tick func()) (config, error) {
	for i := 0; i < 200; i++ {
		time.Sleep(time.Duration(max(d.Interval, 2)) * time.Second)
		var t struct {
			Pending bool   `json:"pending"`
			Token   string `json:"token"`
			Name    string `json:"name"`
		}
		st, code, err := post("/api/code/device/token", "", map[string]string{"device_code": d.DeviceCode}, &t)
		if err != nil {
			continue
		}
		if st != 200 {
			return config{}, errors.New(msg("e_" + code))
		}
		if t.Token != "" {
			c := config{Server: serverURL(), Token: t.Token, Name: t.Name}
			return c, saveConfig(c)
		}
		if tick != nil {
			tick()
		}
	}
	return config{}, errors.New(msg("e_expired"))
}

// Bir oturumdaki beklenmeyen hata uygulamayı kapatmasın: kaydedilir ve kullanıcıya gösterilir.
func crashed() {
	if r := recover(); r != nil {
		fmt.Fprintf(os.Stderr, "hata: %v\n%s\n", r, debug.Stack())
		notify(fmt.Sprintf(msg("appError"), r))
	}
}
