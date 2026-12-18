// Hürzeka Code: proje klasöründe çalışan yazılım yardımcısı. Tek dosya, yalnızca standart kitaplık.
// Model sunucuda çalışır; dosya okuma, yazma ve komutlar bu bilgisayarda, kullanıcının onayıyla yapılır.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

var version = "0.22.0"

type config struct {
	Server string `json:"server"`
	Token  string `json:"token"`
	Name   string `json:"name"`
	Dir    string `json:"dir,omitempty"` // yeni oturumların açılacağı çalışma klasörü: bir kez seçilir, değiştirilene kadar kalır
}

func serverURL() string {
	if v := os.Getenv("HURZEKA_URL"); v != "" {
		return strings.TrimRight(v, "/")
	}
	return "https://hurzeka.com"
}

func configPath() string {
	// Sistem hesabıyla çalışan hizmet, kurulumu yapan kullanıcının ayarını okur (--config KLASÖR).
	if d := os.Getenv("HURZEKA_CONFIG_DIR"); d != "" {
		return filepath.Join(d, "config.json")
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = "."
	}
	return filepath.Join(dir, "hurzeka", "config.json")
}

func loadConfig() config {
	var c config
	if b, err := os.ReadFile(configPath()); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	if c.Server != serverURL() {
		return config{Server: serverURL()}
	}
	return c
}

func saveConfig(c config) error {
	p := configPath()
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(c, "", " ")
	return os.WriteFile(p, b, 0o600)
}

var client = &http.Client{Timeout: 0}

func post(path, token string, body any, out any) (int, string, error) {
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", serverURL()+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	c := &http.Client{Timeout: 30 * time.Second}
	r, err := c.Do(req)
	if err != nil {
		return 0, "", err
	}
	defer r.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if r.StatusCode != 200 {
		var e struct {
			Detail any `json:"detail"`
		}
		_ = json.Unmarshal(raw, &e)
		code, _ := e.Detail.(string)
		return r.StatusCode, code, nil
	}
	if out != nil {
		_ = json.Unmarshal(raw, out)
	}
	return 200, "", nil
}

func login() (config, error) {
	d, err := deviceStart()
	if err != nil {
		return config{}, err
	}
	fmt.Printf("\n%s\n\n  %s\n\n%s %s\n\n", msg("loginOpen"), bold(d.URL), msg("loginCode"), bold(d.UserCode))
	openBrowser(d.URL)
	fmt.Print(dim(msg("loginWait")))
	c, err := deviceWait(d, func() { fmt.Print(dim(".")) })
	fmt.Println()
	if err == nil {
		fmt.Println(green(fmt.Sprintf(msg("loginDone"), c.Name)))
	}
	return c, err
}

func osName() string {
	switch runtime.GOOS {
	case "windows":
		return "Windows"
	case "darwin":
		return "macOS"
	}
	return "Linux"
}

func main() {
	if askpass() {
		return
	}
	args := os.Args[1:]
	for i, a := range args { // --config KLASÖR: ayar dosyasının klasörü; her şeyden önce okunur
		if a == "--config" && i+1 < len(args) {
			os.Setenv("HURZEKA_CONFIG_DIR", args[i+1])
			args = append(append([]string{}, args[:i]...), args[i+2:]...)
			break
		}
	}
	if os.Getenv("HURZEKA_GUI") != "" { // masaüstü kısayolundan açılış: terminal yok, iletiler pencereyle gösterilir
		gui = "1"
	}
	if gui != "" && len(args) > 0 && (args[0] == "server" || args[0] == "sunucu") {
		// Konsolsuz programla sunucu kipi (Windows'ta açılış görevi bunu kullanır): pencere açılmaz, iletiler günlüğe yazılır.
		logTo(filepath.Join(filepath.Dir(configPath()), "sunucu.log"))
		serverCommand(args[1:])
		return
	}
	if gui != "" || (len(args) > 0 && (args[0] == "app" || args[0] == "uygulama")) {
		runApp()
		return
	}
	if len(args) > 0 {
		switch args[0] {
		case "--version", "-v", "version":
			fmt.Println("hurzeka", version)
			return
		case "--help", "-h", "help":
			fmt.Println(msg("help"))
			return
		case "mcp":
			mcpCommand(args[1:])
			return
		case "server", "sunucu":
			serverCommand(args[1:])
			return
		case "login":
			if _, err := login(); err != nil {
				fail(err)
			}
			return
		case "logout":
			c := loadConfig()
			if c.Token != "" {
				_, _, _ = post("/api/code/logout", c.Token, map[string]string{}, nil)
			}
			_ = os.Remove(configPath())
			fmt.Println(msg("logoutDone"))
			return
		}
	}
	// Seçenekler: -c önceki oturumu sürdürür, -r uzaktan kontrolü açar; "remote" ekransız çalışır.
	var cont, far, headless bool
	for len(args) > 0 {
		switch args[0] {
		case "-c", "--continue", "--devam":
			cont = true
		case "-r", "--remote":
			far = true
		case "remote", "uzaktan":
			headless = true
		default:
			goto parsed
		}
		args = args[1:]
	}
parsed:
	enableColors()
	c := loadConfig()
	if c.Token == "" {
		var err error
		if c, err = login(); err != nil {
			fail(err)
		}
	}
	root, err := os.Getwd()
	if err != nil {
		fail(err)
	}
	if r, err := filepath.EvalSymlinks(root); err == nil {
		root = r
	}
	s := &session{cfg: c, root: root, feed: newFeed(), inbox: make(chan answer, 20), asked: make(chan answer, 20), in: bufio.NewReader(os.Stdin), always: map[string]bool{}, jobWake: make(chan struct{}, 1)}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt)
	go func() {
		for range sig {
			if !s.interrupt() {
				s.closeRemote()
				fmt.Println()
				os.Exit(0)
			}
		}
	}()
	if len(args) > 1 && (args[0] == "-p" || args[0] == "--print") {
		s.oneShot = true
		s.lines = make(chan input, 1)
		go s.readInput()
		s.startMCP()
		s.turn(strings.Join(args[1:], " "), nil)
		s.closeMCP()
		return
	}
	if cont {
		if s.load("") {
			fmt.Println(dim(fmt.Sprintf(msg("resumed"), len(s.msgs))))
			if s.fast.Load() {
				fmt.Println(dim(msg("fast")))
			}
		} else {
			fmt.Println(dim(msg("noSaved")))
		}
	} else if _, err := os.Stat(statePath(root)); err == nil {
		fmt.Println(dim(msg("canResume")))
	}
	// Ekransız uzaktan oturum: terminal okunmaz, istekler ve onaylar yalnızca siteden gelir.
	if headless {
		s.done = make(chan struct{})
		if !s.openRemote() {
			os.Exit(1)
		}
		s.repl()
		s.closeBrowser()
		s.closeRemote()
		return
	}
	s.lines = make(chan input, 1)
	go s.readInput()
	if far {
		s.openRemote()
	}
	s.repl()
	s.closeBrowser()
	s.closeRemote()
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, red(err.Error()))
	os.Exit(1)
}
