package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// Sitedeki yan panelin istekleri: dosyalar, git değişiklikleri, terminal, arka plan komutları, tarayıcı görüntüsü.
// İstek oturumun sahibinden gelir (sunucu denetler) ve modelin çalışmasından bağımsız, hemen yanıtlanır.

const panelTextCap = 300_000

func (r *remote) rpc(it answer) {
	defer crashed()
	var a map[string]any
	_ = json.Unmarshal([]byte(it.Value), &a)
	out, err := r.s.panel(it.Text, a)
	if err != nil {
		out = map[string]any{"error": err.Error()}
	}
	r.call("POST", r.sid()+"/reply", map[string]any{"id": it.Ask, "data": out}, nil, 30*time.Second)
}

func pstr(a map[string]any, k string) string {
	v, _ := a[k].(string)
	return v
}

func (s *session) panel(method string, a map[string]any) (map[string]any, error) {
	switch method {
	case "ls":
		return s.panelList(pstr(a, "path"))
	case "read":
		return s.panelRead(pstr(a, "path"))
	case "changes":
		return s.gitChanges()
	case "diff":
		return s.gitDiff(pstr(a, "path"))
	case "term":
		return s.termCall(a)
	case "jobs":
		return s.panelJobs(a)
	case "shot":
		return s.panelShot(pstr(a, "url"))
	}
	return nil, errors.New("unknown request")
}

func cut(text string, n int) (string, bool) {
	if len(text) <= n {
		return text, false
	}
	return strings.ToValidUTF8(text[:n], ""), true
}

func (s *session) panelList(p string) (map[string]any, error) {
	dir, err := s.resolve(p)
	if err != nil {
		return nil, err
	}
	list, err := os.ReadDir(dir)
	if err != nil {
		return nil, errors.New("cannot read folder")
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].IsDir() != list[j].IsDir() {
			return list[i].IsDir()
		}
		return strings.ToLower(list[i].Name()) < strings.ToLower(list[j].Name())
	})
	items := []map[string]any{}
	for _, e := range list {
		if len(items) >= 2000 {
			break
		}
		one := map[string]any{"name": e.Name(), "dir": e.IsDir()}
		if info, err := e.Info(); err == nil && !e.IsDir() {
			one["size"] = info.Size()
		}
		items = append(items, one)
	}
	rel := s.rel(dir)
	if rel == "." {
		rel = ""
	}
	return map[string]any{"path": rel, "items": items, "more": len(list) > len(items)}, nil
}

func (s *session) panelRead(p string) (map[string]any, error) {
	real, err := s.resolve(p)
	if err != nil {
		return nil, err
	}
	text, err := readText(real)
	if err != nil {
		return nil, err
	}
	size := len(text)
	text, more := cut(text, panelTextCap)
	return map[string]any{"path": s.rel(real), "text": text, "cut": more, "size": size}, nil
}

func gitOut(dir string, arg ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	c := exec.CommandContext(ctx, "git", append([]string{"-c", "core.quotepath=false", "-C", dir}, arg...)...)
	hide(c)
	var out bytes.Buffer
	c.Stdout = &out
	err := c.Run()
	return out.String(), err
}

func (s *session) gitTop() string {
	out, err := gitOut(s.root, "rev-parse", "--show-toplevel")
	if err != nil {
		return ""
	}
	return strings.TrimSpace(out)
}

func unquote(p string) string {
	if len(p) > 1 && p[0] == '"' {
		if u, err := strconv.Unquote(p); err == nil {
			return u
		}
	}
	return p
}

// Deponun çalışma ağacındaki değişiklikler: dosya, durum harfi, eklenen ve silinen satır sayısı.
func (s *session) gitChanges() (map[string]any, error) {
	top := s.gitTop()
	if top == "" {
		return map[string]any{"git": false}, nil
	}
	branch, _ := gitOut(top, "rev-parse", "--abbrev-ref", "HEAD")
	status, err := gitOut(top, "status", "--porcelain=v1")
	if err != nil {
		return nil, errors.New("git status failed")
	}
	counts := map[string][2]string{}
	num, err := gitOut(top, "diff", "HEAD", "--numstat")
	if err != nil { // henüz commit yok
		num, _ = gitOut(top, "diff", "--cached", "--numstat")
	}
	for _, l := range strings.Split(num, "\n") {
		if f := strings.SplitN(l, "\t", 3); len(f) == 3 {
			counts[unquote(f[2])] = [2]string{f[0], f[1]}
		}
	}
	files := []map[string]any{}
	for _, l := range strings.Split(status, "\n") {
		if len(l) < 4 || len(files) >= 500 {
			continue
		}
		st, p := strings.TrimSpace(l[:2]), l[3:]
		if i := strings.Index(p, " -> "); i >= 0 {
			p = p[i+4:]
		}
		p = unquote(p)
		one := map[string]any{"path": p, "st": st}
		if c, ok := counts[p]; ok {
			one["add"], one["del"] = c[0], c[1]
		}
		files = append(files, one)
	}
	return map[string]any{"git": true, "branch": strings.TrimSpace(branch), "files": files}, nil
}

func (s *session) gitDiff(p string) (map[string]any, error) {
	top := s.gitTop()
	if top == "" {
		return nil, errors.New("not a git repository")
	}
	p = filepath.ToSlash(filepath.Clean(p))
	if p == "." || filepath.IsAbs(p) || p == ".." || strings.HasPrefix(p, "../") {
		return nil, errors.New("invalid path")
	}
	text, err := gitOut(top, "diff", "HEAD", "--", p)
	if err != nil {
		text, _ = gitOut(top, "diff", "--cached", "--", p)
	}
	if strings.TrimSpace(text) == "" { // izlenmeyen dosya: tamamı eklenmiş sayılır
		full := filepath.Join(top, filepath.FromSlash(strings.TrimSuffix(p, "/")))
		if st, err := os.Stat(full); err == nil && st.IsDir() {
			return map[string]any{"text": "", "dir": true}, nil
		}
		body, err := readText(full)
		if err != nil {
			return nil, err
		}
		body, _ = cut(body, panelTextCap/2)
		text = "+" + strings.ReplaceAll(strings.TrimRight(body, "\n"), "\n", "\n+")
	}
	text, more := cut(text, panelTextCap)
	return map[string]any{"text": text, "cut": more}, nil
}

// Paneldeki terminal: her komut kabukta ayrı çalışır; bulunulan klasör komuttan komuta korunur.
type term struct {
	mu      sync.Mutex
	cwd     string
	out     []byte
	base    int // out[0]'ın akıştaki sırası
	running bool
	code    int
	cancel  context.CancelFunc
}

func (t *term) Write(p []byte) (int, error) {
	t.mu.Lock()
	t.out = append(t.out, p...)
	if len(t.out) > 400_000 {
		drop := len(t.out) - 300_000
		t.out, t.base = t.out[drop:], t.base+drop
	}
	t.mu.Unlock()
	return len(p), nil
}

// Sonu yarım kalmış bir karakterle bitmeyen en uzun baş bölüm.
func wholeRunes(b []byte) int {
	for i := len(b) - 1; i >= 0 && i >= len(b)-4; i-- {
		if utf8.RuneStart(b[i]) {
			if utf8.FullRune(b[i:]) {
				return len(b)
			}
			return i
		}
	}
	return len(b)
}

func (t *term) read(from int) map[string]any {
	t.mu.Lock()
	defer t.mu.Unlock()
	if from < t.base || from > t.base+len(t.out) {
		from = t.base
	}
	part := t.out[from-t.base:]
	if t.running {
		part = part[:wholeRunes(part)]
	}
	return map[string]any{"text": strings.ToValidUTF8(string(part), "?"), "next": from + len(part), "running": t.running, "code": t.code, "cwd": t.cwd}
}

func termScript(command, mark string) string {
	if runtime.GOOS == "windows" {
		return command + "\n$hz = $LASTEXITCODE; [IO.File]::WriteAllText('" + strings.ReplaceAll(mark, "'", "''") + "', (Get-Location).Path); if ($hz -is [int]) { exit $hz }"
	}
	return command + "\n__hz=$?; pwd > '" + strings.ReplaceAll(mark, "'", `'\''`) + "'; exit $__hz"
}

func (s *session) termCall(a map[string]any) (map[string]any, error) {
	s.mu.Lock()
	if s.term == nil {
		s.term = &term{cwd: s.root}
	}
	t := s.term
	s.mu.Unlock()
	from := 0
	if f, ok := a["from"].(float64); ok {
		from = int(f)
	}
	switch pstr(a, "op") {
	case "stop":
		t.mu.Lock()
		if t.cancel != nil {
			t.cancel()
		}
		t.mu.Unlock()
	case "run":
		command := strings.TrimSpace(pstr(a, "cmd"))
		if command == "" {
			return nil, errors.New("empty command")
		}
		t.mu.Lock()
		if t.running {
			t.mu.Unlock()
			return nil, errors.New("a command is still running")
		}
		if st, err := os.Stat(t.cwd); err != nil || !st.IsDir() {
			t.cwd = s.root
		}
		cwd := t.cwd
		t.mu.Unlock()
		f, err := os.CreateTemp("", "hurzeka-cwd-*")
		if err != nil {
			return nil, err
		}
		mark := f.Name()
		f.Close()
		ctx, cancel := context.WithCancel(context.Background())
		cmd := shellCommand(ctx, termScript(command, mark))
		cmd.Dir = cwd
		cmd.Env = append(os.Environ(), "TERM=dumb", "NO_COLOR=1", "PAGER=cat", "GIT_PAGER=cat")
		cmd.Stdout, cmd.Stderr = t, t
		cmd.WaitDelay = 3 * time.Second
		fmt.Fprintf(t, "$ %s\n", command)
		if err := cmd.Start(); err != nil {
			cancel()
			os.Remove(mark)
			fmt.Fprintf(t, "%s\n", err)
			return t.read(from), nil
		}
		t.mu.Lock()
		t.running, t.cancel = true, cancel
		t.mu.Unlock()
		go func() {
			defer crashed()
			err := cmd.Wait()
			code := 0
			var ee interface{ ExitCode() int }
			if ctx.Err() != nil {
				code = -1
			} else if errors.As(err, &ee) {
				code = ee.ExitCode()
			} else if err != nil {
				code = 1
			}
			cancel()
			next := ""
			if raw, err := os.ReadFile(mark); err == nil {
				next = strings.TrimSpace(strings.TrimPrefix(string(raw), "\ufeff"))
			}
			os.Remove(mark)
			t.mu.Lock()
			if st, err := os.Stat(next); next != "" && err == nil && st.IsDir() {
				t.cwd = next
			}
			if n := len(t.out); n > 0 && t.out[n-1] != '\n' {
				t.out = append(t.out, '\n')
			}
			if code < 0 { // site kendi diline çevirir
				t.out = append(t.out, "[stopped]\n"...)
			} else if code > 0 {
				t.out = append(t.out, fmt.Sprintf("[exit %d]\n", code)...)
			}
			t.running, t.code, t.cancel = false, code, nil
			t.mu.Unlock()
		}()
	}
	return t.read(from), nil
}

func (s *session) stopTerm() {
	s.mu.Lock()
	t := s.term
	s.mu.Unlock()
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.cancel != nil {
		t.cancel()
	}
	t.mu.Unlock()
}

// Arka plan komutları: çalışanlar ve bu oturumda bitenler, çıktılarının sonuyla.
func (s *session) panelJobs(a map[string]any) (map[string]any, error) {
	if id := pstr(a, "stop"); id != "" {
		s.mu.Lock()
		j := s.jobs[id]
		s.mu.Unlock()
		if j != nil {
			j.cancel()
			time.Sleep(300 * time.Millisecond)
		}
	}
	list := []map[string]any{}
	s.mu.Lock()
	for _, j := range s.jobs {
		out, state := j.tail(20_000)
		list = append(list, map[string]any{"id": j.id, "command": j.command, "state": state, "secs": int(time.Since(j.began).Seconds()), "out": out})
	}
	s.mu.Unlock()
	sort.Slice(list, func(i, j int) bool {
		x, _ := strconv.Atoi(strings.TrimPrefix(list[i]["id"].(string), "bg"))
		y, _ := strconv.Atoi(strings.TrimPrefix(list[j]["id"].(string), "bg"))
		return x > y
	})
	return map[string]any{"jobs": list}, nil
}

var shotMu sync.Mutex

// Tarayıcı aracının penceresindeki sayfanın görüntüsü. Adres verilirse önce o sayfa açılır.
func (s *session) panelShot(target string) (map[string]any, error) {
	shotMu.Lock()
	defer shotMu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	if target == "" {
		if b := s.web; b == nil {
			return map[string]any{"none": true}, nil
		} else {
			select {
			case <-b.dead:
				return map[string]any{"none": true}, nil
			default:
			}
		}
	}
	if target != "" {
		t, err := s.browserTarget(target)
		if err != nil {
			return nil, err
		}
		target = t
	}
	b, err := s.browserStart(ctx)
	if err != nil {
		return nil, err
	}
	if target != "" {
		done := make(chan struct{})
		b.mu.Lock()
		b.loaded, b.console, b.network = done, nil, nil
		b.mu.Unlock()
		raw, err := b.call(ctx, "Page.navigate", map[string]any{"url": target})
		if err != nil {
			return nil, err
		}
		var r struct{ ErrorText string }
		json.Unmarshal(raw, &r)
		if r.ErrorText != "" {
			return nil, errors.New("the page could not be opened: " + r.ErrorText)
		}
		select {
		case <-done:
		case <-time.After(10 * time.Second):
		case <-b.dead:
			return nil, errors.New("the browser window was closed")
		}
		time.Sleep(600 * time.Millisecond)
	}
	raw, err := b.call(ctx, "Page.captureScreenshot", map[string]any{"format": "jpeg", "quality": 55})
	if err != nil {
		return nil, err
	}
	var shot struct{ Data string }
	json.Unmarshal(raw, &shot)
	if shot.Data == "" || len(shot.Data) > 2_500_000 {
		return nil, errors.New("the screenshot could not be taken")
	}
	out := map[string]any{"image": "data:image/jpeg;base64," + shot.Data}
	if info, err := b.eval(ctx, `JSON.stringify({url: location.href, title: document.title})`); err == nil {
		var i struct{ URL, Title string }
		json.Unmarshal([]byte(info), &i)
		out["url"], out["title"] = i.URL, i.Title
	}
	b.mu.Lock()
	out["console"] = tail(b.console, 30)
	b.mu.Unlock()
	return out, nil
}
