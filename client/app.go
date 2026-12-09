package main

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime/debug"
	"sync"
	"time"
)

// Derlemede -X main.gui=1 verilirse program konsolsuz, pencereli uygulama olarak çalışır.
var gui string

// Pencereli uygulama: sitedeki Code sekmesini kendi penceresinde açar ve bu bilgisayarı siteye bağlar.
// Oturumlar siteden başlatılır: klasör bu bilgisayarda seçilir, dosyalar ve komutlar burada çalışır.
type host struct {
	id   string
	cfg  config
	mu   sync.Mutex
	live map[string]*session // klasör -> açık oturum
}

func runApp() {
	if gui != "" {
		logTo(filepath.Join(filepath.Dir(configPath()), "uygulama.log"))
	}
	fmt.Println("Hürzeka Code", version, time.Now().Format(time.RFC3339))
	// Aynı anda tek uygulama: ikincisi yalnızca uyarır.
	lock, err := net.Listen("tcp", "127.0.0.1:47613")
	if err != nil {
		notify(msg("appRunning"))
		return
	}
	defer lock.Close()
	h := &host{cfg: loadConfig(), live: map[string]*session{}}
	url := serverURL() + "/sohbet#code"
	if h.cfg.Token == "" {
		// İlk açılış: bağlanma onayı uygulamanın kendi penceresinde verilir; üye orada siteye de girmiş olur.
		d, err := deviceStart()
		if err != nil {
			notify(err.Error())
			return
		}
		url = d.URL
		go func() {
			c, err := deviceWait(d, nil)
			if err != nil {
				notify(err.Error())
				os.Exit(1)
			}
			h.cfg = c
			h.poll()
		}()
	} else {
		go h.poll()
	}
	openWindow(url)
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
			ID    string `json:"id"`
			Items []struct {
				Type string `json:"type"`
				Sid  string `json:"sid"`
				Cwd  string `json:"cwd"`
			} `json:"items"`
		}
		st := r.call("POST", "host", map[string]string{"id": id, "name": name, "os": osName(), "version": version}, &out, 40*time.Second)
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
			case "start":
				go func() {
					defer crashed()
					if dir := pickFolder(msg("pickTitle")); dir != "" {
						h.start(dir, "")
					}
				}()
			case "resume":
				go func() {
					defer crashed()
					h.start(it.Cwd, it.Sid)
				}()
			}
		}
	}
}

func (h *host) start(root, sid string) {
	if r, err := filepath.EvalSymlinks(root); err == nil {
		root = r
	}
	if st, err := os.Stat(root); err != nil || !st.IsDir() {
		notify(fmt.Sprintf(msg("noFolder"), root))
		return
	}
	s := &session{cfg: h.cfg, root: root, always: map[string]bool{}, done: make(chan struct{})}
	h.mu.Lock()
	if old := h.live[root]; old != nil { // bu klasörde açık oturum var
		h.mu.Unlock()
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
	s.repl()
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
