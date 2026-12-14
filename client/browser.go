package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Tarayıcı aracı: bilgisayarda kurulu Chromium tabanlı tarayıcıyı (Chrome, Edge, Chromium, Brave) ayrı bir profille,
// görünür bir pencerede açar ve DevTools protokolüyle konuşur: sayfa açar, konsolu ve ağ isteklerini toplar,
// sayfada JavaScript çalıştırır, HTML'i ve görünen metni okur. Üyenin kendi tarayıcı profiline (çerezler, oturumlar) dokunmaz.

const browserLogCap = 400

type browser struct {
	mu      sync.Mutex
	cmd     *exec.Cmd
	conn    net.Conn
	rd      *bufio.Reader
	wmu     sync.Mutex
	next    int
	wait    map[int]chan cdpReply
	console []string
	network []string
	reqs    map[string]string // requestId → "GET adres"
	loaded  chan struct{}
	dead    chan struct{}
}

type cdpReply struct {
	Result json.RawMessage
	Err    string
}

// Kurulu tarayıcıyı bulur. HURZEKA_BROWSER ile başka bir yol verilebilir.
func browserPath() string {
	if p := os.Getenv("HURZEKA_BROWSER"); p != "" {
		return p
	}
	var list []string
	if runtime.GOOS == "windows" {
		for _, root := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), os.Getenv("LocalAppData")} {
			if root != "" {
				list = append(list, filepath.Join(root, `Google\Chrome\Application\chrome.exe`), filepath.Join(root, `Microsoft\Edge\Application\msedge.exe`),
					filepath.Join(root, `BraveSoftware\Brave-Browser\Application\brave.exe`), filepath.Join(root, `Chromium\Application\chrome.exe`))
			}
		}
	} else {
		for _, n := range []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"} {
			if p, err := exec.LookPath(n); err == nil {
				list = append(list, p)
			}
		}
		list = append(list, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge")
	}
	for _, p := range list {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

// Profil klasörünü çalışan bir tarayıcı kullanıyor mu: Linux ve macOS'ta kilit bağlantısı durur, Windows'ta kilit dosyası açılamaz.
func profileBusy(dir string) bool {
	if _, err := os.Lstat(filepath.Join(dir, "SingletonLock")); err == nil {
		return true
	}
	if runtime.GOOS == "windows" {
		f, err := os.OpenFile(filepath.Join(dir, "lockfile"), os.O_RDWR, 0)
		if err == nil {
			f.Close()
		}
		return err != nil && !os.IsNotExist(err)
	}
	return false
}

func (s *session) browserStart(ctx context.Context) (*browser, error) {
	if b := s.web; b != nil {
		select {
		case <-b.dead:
		default:
			return b, nil
		}
	}
	bin := browserPath()
	if bin == "" {
		return nil, errors.New("no Chromium-based browser (Chrome, Edge, Chromium, Brave) is installed on this computer")
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		cache = os.TempDir()
	}
	// Aynı bilgisayarda başka bir oturumun tarayıcısı açıksa profil kilitlidir: yedek profil kullanılır.
	dir := filepath.Join(cache, "hurzeka", "browser")
	for i := 2; i <= 6 && profileBusy(dir); i++ {
		dir = filepath.Join(cache, "hurzeka", "browser-"+strconv.Itoa(i))
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	port := filepath.Join(dir, "DevToolsActivePort")
	os.Remove(port)
	flags := []string{"--remote-debugging-port=0", "--user-data-dir=" + dir, "--no-first-run", "--no-default-browser-check", "--disable-features=Translate", "--new-window"}
	if runtime.GOOS == "linux" && os.Getenv("DISPLAY") == "" && os.Getenv("WAYLAND_DISPLAY") == "" {
		flags = append(flags, "--headless=new") // ekransız makine: pencere açılamaz, sayfa yine incelenir
	}
	flags = append(flags, strings.Fields(os.Getenv("HURZEKA_BROWSER_FLAGS"))...)
	cmd := exec.Command(bin, append(flags, "about:blank")...)
	hide(cmd)
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	b := &browser{cmd: cmd, wait: map[int]chan cdpReply{}, reqs: map[string]string{}, dead: make(chan struct{})}
	fail := func(err error) (*browser, error) { b.close(); return nil, err }
	// Tarayıcı açılınca bağlantı noktasını profil klasörüne yazar.
	var addr string
	for i := 0; i < 150 && addr == ""; i++ {
		if raw, err := os.ReadFile(port); err == nil {
			if l := strings.Split(string(raw), "\n"); len(l) > 0 && strings.TrimSpace(l[0]) != "" {
				addr = "127.0.0.1:" + strings.TrimSpace(l[0])
			}
		}
		if addr == "" {
			select {
			case <-ctx.Done():
				return fail(ctx.Err())
			case <-time.After(100 * time.Millisecond):
			}
		}
	}
	if addr == "" {
		return fail(errors.New("the browser did not start"))
	}
	var pages []struct{ Type, WebSocketDebuggerUrl string }
	for i := 0; i < 30; i++ {
		if res, err := http.Get("http://" + addr + "/json/list"); err == nil {
			json.NewDecoder(res.Body).Decode(&pages)
			res.Body.Close()
		}
		if len(pages) > 0 {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	target := ""
	for _, p := range pages {
		if p.Type == "page" {
			target = p.WebSocketDebuggerUrl
			break
		}
	}
	if target == "" {
		return fail(errors.New("the browser opened no page"))
	}
	if err := b.dial(target); err != nil {
		return fail(err)
	}
	go b.read()
	for _, m := range []string{"Page.enable", "Runtime.enable", "Log.enable", "Network.enable"} {
		if _, err := b.call(ctx, m, nil); err != nil {
			return fail(err)
		}
	}
	s.web = b
	return b, nil
}

// Yalın WebSocket istemcisi: DevTools yalnızca bu bilgisayardan (127.0.0.1) dinler.
func (b *browser) dial(target string) error {
	u, err := url.Parse(target)
	if err != nil {
		return err
	}
	c, err := net.DialTimeout("tcp", u.Host, 5*time.Second)
	if err != nil {
		return err
	}
	key := make([]byte, 16)
	rand.Read(key)
	fmt.Fprintf(c, "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n", u.RequestURI(), u.Host, base64.StdEncoding.EncodeToString(key))
	rd := bufio.NewReaderSize(c, 1<<16)
	res, err := http.ReadResponse(rd, nil)
	if err != nil || res.StatusCode != 101 {
		c.Close()
		return errors.New("could not connect to the browser")
	}
	b.conn, b.rd = c, rd
	return nil
}

func (b *browser) send(op byte, data []byte) error {
	b.wmu.Lock()
	defer b.wmu.Unlock()
	h := []byte{0x80 | op}
	switch n := len(data); {
	case n < 126:
		h = append(h, 0x80|byte(n))
	case n < 1<<16:
		h = append(h, 0x80|126, byte(n>>8), byte(n))
	default:
		h = append(h, 0x80|127)
		h = binary.BigEndian.AppendUint64(h, uint64(n))
	}
	mask := make([]byte, 4)
	rand.Read(mask)
	out := append(h, mask...)
	for i, c := range data {
		out = append(out, c^mask[i%4])
	}
	_, err := b.conn.Write(out)
	return err
}

func (b *browser) frame() (byte, bool, []byte, error) {
	h := make([]byte, 2)
	if _, err := io.ReadFull(b.rd, h); err != nil {
		return 0, false, nil, err
	}
	n := uint64(h[1] & 0x7f)
	if n == 126 {
		x := make([]byte, 2)
		if _, err := io.ReadFull(b.rd, x); err != nil {
			return 0, false, nil, err
		}
		n = uint64(binary.BigEndian.Uint16(x))
	} else if n == 127 {
		x := make([]byte, 8)
		if _, err := io.ReadFull(b.rd, x); err != nil {
			return 0, false, nil, err
		}
		n = binary.BigEndian.Uint64(x)
	}
	if n > 64<<20 {
		return 0, false, nil, errors.New("frame too large")
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(b.rd, data); err != nil {
		return 0, false, nil, err
	}
	return h[0] & 0x0f, h[0]&0x80 != 0, data, nil
}

func (b *browser) read() {
	defer b.close()
	var whole []byte
	for {
		op, fin, data, err := b.frame()
		if err != nil || op == 8 {
			return
		}
		if op == 9 {
			b.send(10, data)
			continue
		}
		if op > 2 {
			continue
		}
		whole = append(whole, data...)
		if !fin {
			continue
		}
		var m struct {
			ID     int
			Method string
			Params json.RawMessage
			Result json.RawMessage
			Error  *struct{ Message string }
		}
		err = json.Unmarshal(whole, &m)
		whole = nil
		if err != nil {
			continue
		}
		if m.ID != 0 {
			b.mu.Lock()
			ch := b.wait[m.ID]
			delete(b.wait, m.ID)
			b.mu.Unlock()
			if ch != nil {
				r := cdpReply{Result: m.Result}
				if m.Error != nil {
					r.Err = m.Error.Message
				}
				ch <- r
			}
			continue
		}
		b.event(m.Method, m.Params)
	}
}

type remoteObj struct {
	Type, Subtype, Description string
	Value                      json.RawMessage
	Preview                    *struct {
		Overflow   bool
		Properties []struct{ Name, Value string }
	}
}

func remoteText(o remoteObj) string {
	if p := o.Preview; p != nil && len(p.Properties) > 0 {
		parts := make([]string, len(p.Properties))
		for i, x := range p.Properties {
			parts[i] = x.Name + ": " + x.Value
		}
		more := ""
		if p.Overflow {
			more = ", …"
		}
		return "{" + strings.Join(parts, ", ") + more + "}"
	}
	if o.Type == "string" {
		var v string
		json.Unmarshal(o.Value, &v)
		return v
	}
	if len(o.Value) > 0 {
		return string(o.Value)
	}
	if o.Description != "" {
		return o.Description
	}
	if o.Subtype != "" {
		return o.Subtype
	}
	return o.Type
}

func keep(list []string, line string) []string {
	if len(line) > 2000 {
		line = line[:2000] + "…"
	}
	list = append(list, line)
	if len(list) > browserLogCap {
		list = list[len(list)-browserLogCap:]
	}
	return list
}

func (b *browser) event(method string, raw json.RawMessage) {
	b.mu.Lock()
	defer b.mu.Unlock()
	switch method {
	case "Runtime.consoleAPICalled":
		var p struct {
			Type       string
			Args       []remoteObj
			StackTrace struct {
				CallFrames []struct {
					URL        string
					LineNumber int
				}
			}
		}
		json.Unmarshal(raw, &p)
		parts := make([]string, len(p.Args))
		for i, a := range p.Args {
			parts[i] = remoteText(a)
		}
		at := ""
		if f := p.StackTrace.CallFrames; len(f) > 0 && f[0].URL != "" {
			at = "  (" + f[0].URL + ":" + strconv.Itoa(f[0].LineNumber+1) + ")"
		}
		b.console = keep(b.console, "["+p.Type+"] "+strings.Join(parts, " ")+at)
	case "Runtime.exceptionThrown":
		var p struct {
			ExceptionDetails struct {
				Text       string
				URL        string
				LineNumber int
				Exception  struct{ Description string }
			}
		}
		json.Unmarshal(raw, &p)
		d := p.ExceptionDetails
		text := d.Exception.Description
		if text == "" {
			text = d.Text
		}
		at := ""
		if d.URL != "" {
			at = "  (" + d.URL + ":" + strconv.Itoa(d.LineNumber+1) + ")"
		}
		b.console = keep(b.console, "[exception] "+text+at)
	case "Log.entryAdded":
		var p struct {
			Entry struct{ Source, Level, Text, URL string }
		}
		json.Unmarshal(raw, &p)
		at := ""
		if p.Entry.URL != "" {
			at = "  (" + p.Entry.URL + ")"
		}
		b.console = keep(b.console, "["+p.Entry.Source+" "+p.Entry.Level+"] "+p.Entry.Text+at)
	case "Network.requestWillBeSent":
		var p struct {
			RequestId string
			Request   struct{ Method, URL string }
		}
		json.Unmarshal(raw, &p)
		if len(b.reqs) > 2000 {
			b.reqs = map[string]string{}
		}
		if !strings.HasPrefix(p.Request.URL, "data:") {
			b.reqs[p.RequestId] = p.Request.Method + " " + p.Request.URL
		}
	case "Network.responseReceived":
		var p struct {
			RequestId string
			Type      string
			Response  struct {
				Status   int
				MimeType string
			}
		}
		json.Unmarshal(raw, &p)
		if r, ok := b.reqs[p.RequestId]; ok {
			b.network = keep(b.network, strconv.Itoa(p.Response.Status)+" "+r+"  ["+p.Type+" "+p.Response.MimeType+"]")
			delete(b.reqs, p.RequestId)
		}
	case "Network.loadingFailed":
		var p struct {
			RequestId, ErrorText, BlockedReason string
			Canceled                            bool
		}
		json.Unmarshal(raw, &p)
		if r, ok := b.reqs[p.RequestId]; ok {
			why := p.ErrorText
			if p.BlockedReason != "" {
				why += " blocked:" + p.BlockedReason
			}
			b.network = keep(b.network, "FAILED "+r+"  ["+why+"]")
			delete(b.reqs, p.RequestId)
		}
	case "Page.loadEventFired":
		if b.loaded != nil {
			close(b.loaded)
			b.loaded = nil
		}
	}
}

func (b *browser) call(ctx context.Context, method string, params any) (json.RawMessage, error) {
	ch := make(chan cdpReply, 1)
	b.mu.Lock()
	b.next++
	id := b.next
	b.wait[id] = ch
	b.mu.Unlock()
	if params == nil {
		params = map[string]any{}
	}
	raw, _ := json.Marshal(map[string]any{"id": id, "method": method, "params": params})
	if err := b.send(1, raw); err != nil {
		return nil, errors.New("the browser window was closed")
	}
	select {
	case r := <-ch:
		if r.Err != "" {
			return nil, errors.New(r.Err)
		}
		return r.Result, nil
	case <-b.dead:
		return nil, errors.New("the browser window was closed")
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (b *browser) close() {
	b.mu.Lock()
	defer b.mu.Unlock()
	select {
	case <-b.dead:
		return
	default:
	}
	close(b.dead)
	if b.conn != nil {
		b.conn.Close()
	}
	if b.cmd != nil && b.cmd.Process != nil {
		b.cmd.Process.Kill()
		go b.cmd.Wait()
	}
}

func (s *session) closeBrowser() {
	if s.web != nil {
		s.web.close()
		s.web = nil
	}
}

// Sayfada bir ifade çalıştırır; sonucu metin olarak döndürür.
func (b *browser) eval(ctx context.Context, expr string) (string, error) {
	raw, err := b.call(ctx, "Runtime.evaluate", map[string]any{"expression": expr, "returnByValue": true, "awaitPromise": true, "userGesture": true, "replMode": true, "timeout": 20000})
	if err != nil {
		return "", err
	}
	var r struct {
		Result           remoteObj
		ExceptionDetails *struct {
			Text      string
			Exception struct{ Description string }
		}
	}
	json.Unmarshal(raw, &r)
	if e := r.ExceptionDetails; e != nil {
		if e.Exception.Description != "" {
			return "", errors.New(e.Exception.Description)
		}
		return "", errors.New(e.Text)
	}
	return remoteText(r.Result), nil
}

// Açılacak adres: http(s) adresi ya da proje klasöründeki bir dosya.
func (s *session) browserTarget(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", errors.New("url is required")
	}
	low := strings.ToLower(raw)
	if strings.HasPrefix(low, "http://") || strings.HasPrefix(low, "https://") {
		if u, err := url.Parse(raw); err != nil || u.Host == "" {
			return "", errors.New("the address is not valid")
		}
		return raw, nil
	}
	if strings.Contains(raw, "://") || strings.HasPrefix(low, "javascript:") || strings.HasPrefix(low, "data:") || strings.HasPrefix(low, "file:") {
		return "", errors.New("only http(s) addresses and files in the project folder can be opened")
	}
	if !strings.ContainsAny(raw, `/\`) && strings.Contains(raw, ".") {
		if _, err := os.Stat(filepath.Join(s.root, raw)); err != nil { // dosya değil: "ornek.com" gibi bir alan adı
			return "https://" + raw, nil
		}
	}
	p, err := s.resolve(raw)
	if err != nil {
		return "", err
	}
	if st, err := os.Stat(p); err != nil || st.IsDir() {
		return "", errors.New("no such file in the project")
	}
	return (&url.URL{Scheme: "file", Path: filepath.ToSlash(prefixSlash(p))}).String(), nil
}

func prefixSlash(p string) string {
	if !strings.HasPrefix(p, "/") {
		return "/" + p // Windows: C:\x → /C:/x
	}
	return p
}

func tail(list []string, n int) string {
	if n <= 0 || n > len(list) {
		n = min(len(list), 100)
	}
	if len(list) == 0 {
		return "(empty)"
	}
	return strings.Join(list[len(list)-n:], "\n")
}

func (s *session) browse(ctx context.Context, a args) (string, error) {
	act := strings.ToLower(strings.TrimSpace(a.Action))
	if act == "" {
		act = "open"
	}
	label := "browser " + act
	detail := ""
	switch act {
	case "open":
		t, err := s.browserTarget(a.URL)
		if err != nil {
			return "", err
		}
		a.URL, detail = t, t
	case "eval":
		if strings.TrimSpace(a.Expression) == "" {
			return "", errors.New("expression is required")
		}
		detail = a.Expression
	case "html", "text":
		detail = a.Selector
	case "console", "network", "screenshot", "reload", "close":
	default:
		return "", errors.New("unknown action; use open, console, network, eval, html, text, screenshot, reload or close")
	}
	fmt.Println("\n" + accent("● "+label))
	if detail != "" {
		show("  ", bold, detail, 12)
	}
	// Sayfa açmak ve sayfada kod çalıştırmak onay ister; okumak (konsol, ağ, HTML, metin) istemez.
	if act == "open" || act == "eval" {
		if ok, reason := s.approve("browser", msg("askBrowser"), true, label, detail); !ok {
			return declined(reason), nil
		}
	} else {
		s.emit("tool", "text", strings.TrimSpace(label+" "+detail))
	}
	if act == "close" {
		s.closeBrowser()
		return "Browser closed.", nil
	}
	if s.web == nil && act != "open" {
		return "", errors.New("no page is open; use action open first")
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	b, err := s.browserStart(ctx)
	if err != nil {
		return "", err
	}
	out := ""
	switch act {
	case "open", "reload":
		done := make(chan struct{})
		b.mu.Lock()
		b.loaded, b.console, b.network = done, nil, nil
		b.mu.Unlock()
		if act == "reload" {
			_, err = b.call(ctx, "Page.reload", map[string]any{"ignoreCache": true})
		} else {
			var raw json.RawMessage
			if raw, err = b.call(ctx, "Page.navigate", map[string]any{"url": a.URL}); err == nil {
				var r struct{ ErrorText string }
				json.Unmarshal(raw, &r)
				if r.ErrorText != "" {
					err = errors.New("the page could not be opened: " + r.ErrorText)
				}
			}
			b.call(ctx, "Page.bringToFront", nil)
		}
		if err != nil {
			return "", err
		}
		state := "loaded"
		select {
		case <-done:
		case <-time.After(12 * time.Second):
			state = "still loading after 12 seconds"
		case <-b.dead:
			return "", errors.New("the browser window was closed")
		case <-ctx.Done():
			return "", ctx.Err()
		}
		time.Sleep(700 * time.Millisecond) // yüklenince çalışan betiklerin konsol çıktısı gelsin
		info, _ := b.eval(ctx, `JSON.stringify({url: location.href, title: document.title})`)
		b.mu.Lock()
		out = "Page " + state + ": " + info + "\n\nConsole (" + strconv.Itoa(len(b.console)) + " lines):\n" + tail(b.console, 40)
		bad := []string{}
		for _, l := range b.network {
			if strings.HasPrefix(l, "FAILED") || l[0] == '4' || l[0] == '5' {
				bad = append(bad, l)
			}
		}
		out += "\n\nNetwork: " + strconv.Itoa(len(b.network)) + " requests, " + strconv.Itoa(len(bad)) + " failed"
		if len(bad) > 0 {
			out += "\n" + tail(bad, 30)
		}
		b.mu.Unlock()
	case "console":
		b.mu.Lock()
		out = tail(b.console, a.Limit)
		b.mu.Unlock()
	case "network":
		b.mu.Lock()
		out = tail(b.network, a.Limit)
		b.mu.Unlock()
	case "eval":
		out, err = b.eval(ctx, a.Expression)
	case "html", "text":
		prop := "outerHTML"
		if act == "text" {
			prop = "innerText"
		}
		sel, _ := json.Marshal(a.Selector)
		out, err = b.eval(ctx, `(() => { const s = `+string(sel)+`, e = s ? document.querySelector(s) : document.documentElement; if (!e) throw new Error("no element matches the selector"); return e.`+prop+`; })()`)
	case "screenshot":
		var raw json.RawMessage
		if raw, err = b.call(ctx, "Page.captureScreenshot", map[string]any{"format": "png"}); err == nil {
			var r struct{ Data string }
			json.Unmarshal(raw, &r)
			png, _ := base64.StdEncoding.DecodeString(r.Data)
			p := filepath.Join(os.TempDir(), "hurzeka-screenshot-"+strconv.FormatInt(time.Now().Unix(), 10)+".png")
			if err = os.WriteFile(p, png, 0o600); err == nil {
				out = "Screenshot saved: " + p
			}
		}
	}
	if err != nil {
		return "", err
	}
	if out == "" {
		out = "(empty)"
	}
	out = strings.ToValidUTF8(strings.ReplaceAll(out, "\x00", ""), "?")
	lines := strings.Split(out, "\n")
	s.emit("result", "text", clipText(strings.Join(lines[:min(len(lines), 30)], "\n"), 4000))
	return out, nil
}

func clipText(t string, n int) string {
	if len(t) > n {
		return strings.ToValidUTF8(t[:n], "") + "…"
	}
	return t
}
