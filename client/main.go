// Hürzeka Code: proje klasöründe çalışan yazılım yardımcısı. Tek dosya, yalnızca standart kitaplık.
// Model sunucuda çalışır; dosya okuma, yazma ve komutlar bu bilgisayarda, kullanıcının onayıyla yapılır.
package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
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

var version = "0.3.0"

type config struct {
	Server string `json:"server"`
	Token  string `json:"token"`
	Name   string `json:"name"`
}

func serverURL() string {
	if v := os.Getenv("HURZEKA_URL"); v != "" {
		return strings.TrimRight(v, "/")
	}
	return "https://hurzeka.com"
}

func configPath() string {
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
	host, _ := os.Hostname()
	var d struct {
		DeviceCode string `json:"device_code"`
		UserCode   string `json:"user_code"`
		URL        string `json:"url"`
		Interval   int    `json:"interval"`
	}
	st, code, err := post("/api/code/device", "", map[string]string{"name": host + " (" + osName() + ")"}, &d)
	if err != nil {
		return config{}, err
	}
	if st != 200 {
		return config{}, errors.New(msg("e_" + code))
	}
	fmt.Printf("\n%s\n\n  %s\n\n%s %s\n\n", msg("loginOpen"), bold(d.URL), msg("loginCode"), bold(d.UserCode))
	openBrowser(d.URL)
	fmt.Print(dim(msg("loginWait")))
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
			fmt.Println()
			return config{}, errors.New(msg("e_" + code))
		}
		if t.Token != "" {
			c := config{Server: serverURL(), Token: t.Token, Name: t.Name}
			fmt.Printf("\n%s\n", green(fmt.Sprintf(msg("loginDone"), t.Name)))
			return c, saveConfig(c)
		}
		fmt.Print(dim("."))
	}
	return config{}, errors.New(msg("e_expired"))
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
	args := os.Args[1:]
	if len(args) > 0 {
		switch args[0] {
		case "--version", "-v", "version":
			fmt.Println("hurzeka", version)
			return
		case "--help", "-h", "help":
			fmt.Println(msg("help"))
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
	s := &session{cfg: c, root: root, in: bufio.NewReader(os.Stdin), always: map[string]bool{}}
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
	// Ekransız uzaktan oturum: terminal okunmaz, istekler ve onaylar yalnızca siteden gelir.
	if len(args) > 0 && (args[0] == "remote" || args[0] == "uzaktan") {
		if !s.openRemote() {
			os.Exit(1)
		}
		s.repl()
		return
	}
	s.lines = make(chan input, 1)
	go s.readInput()
	if len(args) > 1 && (args[0] == "-p" || args[0] == "--print") {
		s.oneShot = true
		s.turn(strings.Join(args[1:], " "))
		return
	}
	if len(args) > 0 && (args[0] == "--remote" || args[0] == "-r") {
		s.openRemote()
	}
	s.repl()
	s.closeRemote()
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, red(err.Error()))
	os.Exit(1)
}
