package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Sunucudaki yardımcı uçlar: arama, sayfa okuma, hafıza, özet. Araçları program çalıştırır, bu işleri sunucu yapar.
func (s *session) api(ctx context.Context, path string, body, out any, timeout time.Duration) (int, string) {
	b, _ := json.Marshal(body)
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "POST", serverURL()+path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.cfg.Token)
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	r, err := client.Do(req)
	if err != nil {
		return 0, err.Error()
	}
	defer r.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(r.Body, 4<<20))
	if r.StatusCode != 200 {
		var e struct {
			Detail any `json:"detail"`
		}
		_ = json.Unmarshal(raw, &e)
		code, _ := e.Detail.(string)
		return r.StatusCode, code
	}
	if out != nil {
		_ = json.Unmarshal(raw, out)
	}
	return 200, ""
}

func (s *session) webSearch(ctx context.Context, a args) (string, error) {
	q := strings.TrimSpace(a.Query)
	if q == "" {
		return "", errors.New("query is required")
	}
	fmt.Println(dim("● web_search " + q))
	s.emit("tool", "text", "web_search "+q)
	var out struct {
		Results []struct{ Title, URL, Text string } `json:"results"`
	}
	if st, code := s.api(ctx, "/api/code/tool/search", map[string]string{"query": q}, &out, 40*time.Second); st != 200 {
		return "", fmt.Errorf("search is not available right now (%d %s)", st, code)
	}
	if len(out.Results) == 0 {
		return "No results.", nil
	}
	var b strings.Builder
	for i, r := range out.Results {
		fmt.Fprintf(&b, "%d. %s\n%s\n%s\n\n", i+1, r.Title, r.URL, r.Text)
	}
	return b.String(), nil
}

func (s *session) webFetch(ctx context.Context, a args) (string, error) {
	if !strings.HasPrefix(a.URL, "http://") && !strings.HasPrefix(a.URL, "https://") {
		return "", errors.New("url must start with http:// or https://")
	}
	fmt.Println(dim("● web_fetch " + a.URL))
	s.emit("tool", "text", "web_fetch "+a.URL)
	var out struct{ Title, Text string }
	if st, code := s.api(ctx, "/api/code/tool/read", map[string]string{"url": a.URL}, &out, 60*time.Second); st != 200 {
		return "", fmt.Errorf("the page could not be read (%d %s)", st, code)
	}
	if strings.TrimSpace(out.Text) == "" {
		return "The page has no readable text.", nil
	}
	return out.Title + "\n\n" + out.Text, nil
}

func (s *session) memory(ctx context.Context, a args) (string, error) {
	text := strings.TrimSpace(a.Text)
	if text == "" || (a.Action != "save" && a.Action != "delete") {
		return "", errors.New("action (save or delete) and text are required")
	}
	fmt.Println(dim("● memory " + a.Action + " " + text))
	s.emit("tool", "text", "memory "+a.Action+" "+text)
	var out struct{ Changed, Notes int }
	st, code := s.api(ctx, "/api/code/tool/memory", map[string]string{"action": a.Action, "text": text}, &out, 30*time.Second)
	if code == "memory_full" {
		return "", errors.New("memory is full: delete notes that no longer matter, then save again")
	}
	if st != 200 {
		return "", fmt.Errorf("memory could not be changed (%d %s)", st, code)
	}
	if a.Action == "delete" {
		return fmt.Sprintf("Deleted %d note(s); %d left.", out.Changed, out.Notes), nil
	}
	return fmt.Sprintf("Saved. The memory now has %d note(s).", out.Notes), nil
}

// Arka planda çalışan komut: çıktısının son bölümü tutulur.
type job struct {
	id, command string
	mu          sync.Mutex
	out         []byte
	state       string // "" çalışıyor; bitince "exit code N" ya da "stopped"
	cancel      context.CancelFunc
	began       time.Time
}

func (j *job) Write(p []byte) (int, error) {
	j.mu.Lock()
	j.out = append(j.out, p...)
	if len(j.out) > 200_000 {
		j.out = j.out[len(j.out)-150_000:]
	}
	j.mu.Unlock()
	return len(p), nil
}

func (j *job) tail(n int) (string, string) {
	j.mu.Lock()
	defer j.mu.Unlock()
	o := j.out
	if len(o) > n {
		o = o[len(o)-n:]
	}
	return strings.ToValidUTF8(string(o), "?"), j.state
}

const maxJobs = 6

func (s *session) runBackground(a args) (string, error) {
	s.mu.Lock()
	alive := 0
	for _, j := range s.jobs {
		if _, st := j.tail(0); st == "" {
			alive++
		}
	}
	s.mu.Unlock()
	if alive >= maxJobs {
		return "", errors.New("too many background commands are running; stop one with command_output kill=true")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cmd := shellCommand(ctx, a.Command)
	cmd.Dir = s.root
	s.mu.Lock()
	s.jobSeq++
	j := &job{id: "bg" + strconv.Itoa(s.jobSeq), command: a.Command, cancel: cancel, began: time.Now()}
	if s.jobs == nil {
		s.jobs = map[string]*job{}
	}
	s.jobs[j.id] = j
	s.mu.Unlock()
	cmd.Stdout, cmd.Stderr = j, j
	cmd.WaitDelay = 3 * time.Second
	if err := cmd.Start(); err != nil {
		cancel()
		j.mu.Lock()
		j.state = "could not start"
		j.mu.Unlock()
		return "", err
	}
	go s.watch(j, cmd, ctx)
	fmt.Println(dim("  [" + j.id + "]"))
	s.emit("result", "text", "["+j.id+": "+msg("bgStarted")+"]")
	return "Started in the background as " + j.id + ". Read it with command_output; you will be told when it ends.", nil
}

func (s *session) watch(j *job, cmd *exec.Cmd, ctx context.Context) {
	defer crashed()
	err := cmd.Wait()
	state := "exit code 0"
	if ctx.Err() != nil {
		state = "stopped"
	} else if err != nil {
		var ee interface{ ExitCode() int }
		if errors.As(err, &ee) {
			state = fmt.Sprintf("exit code %d", ee.ExitCode())
		} else {
			state = "failed: " + err.Error()
		}
	}
	j.mu.Lock()
	j.state = state
	j.mu.Unlock()
	j.cancel()
	if state == "stopped" {
		return // modelin ya da oturumun durdurduğu komut için ayrıca haber verilmez
	}
	out, _ := j.tail(3000)
	s.mu.Lock()
	s.jobNotes = append(s.jobNotes, fmt.Sprintf("[Background command %s ended: %s, ran %d s]\n$ %s\n%s", j.id, state, int(time.Since(j.began).Seconds()), j.command, out))
	s.mu.Unlock()
	select {
	case s.jobWake <- struct{}{}:
	default:
	}
}

// Biten arka plan komutlarının haberlerini alır.
func (s *session) takeJobNotes() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	n := strings.Join(s.jobNotes, "\n\n")
	s.jobNotes = nil
	return n
}

func (s *session) stopJobs() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, j := range s.jobs {
		j.cancel()
	}
}

func (s *session) commandOutput(a args) (string, error) {
	s.mu.Lock()
	j := s.jobs[strings.TrimSpace(a.ID)]
	s.mu.Unlock()
	if j == nil {
		return "", errors.New("no background command with that id")
	}
	fmt.Println(dim("● command_output " + j.id))
	s.emit("tool", "text", "command_output "+j.id)
	if a.Kill {
		j.cancel()
		time.Sleep(300 * time.Millisecond)
	}
	out, state := j.tail(outputCap)
	if state == "" {
		state = fmt.Sprintf("still running, %d s", int(time.Since(j.began).Seconds()))
		if a.Kill {
			state = "stopping"
		}
	}
	if out == "" {
		out = "(no output)"
	}
	return out + "\n[" + state + "]", nil
}

// Yardımcı araştırmacı: ayrı bir yazışmada, yalnızca okuma araçlarıyla çalışır ve raporunu döndürür.
var helperTools = map[string]bool{"list_dir": true, "read_file": true, "search": true, "web_search": true, "web_fetch": true}

func (s *session) delegate(ctx context.Context, a args) (string, error) {
	task := strings.TrimSpace(a.Task)
	if task == "" {
		return "", errors.New("task is required")
	}
	if s.sub != nil {
		return "", errors.New("a helper cannot delegate")
	}
	line, _, _ := strings.Cut(task, "\n")
	if r := []rune(line); len(r) > 120 {
		line = string(r[:120]) + "…"
	}
	fmt.Println(dim("● delegate " + line))
	s.emit("tool", "text", "delegate "+line)
	msgs := []map[string]any{{"role": "user", "content": task}}
	s.sub = &msgs
	defer func() { s.sub = nil }()
	last := ""
	for i := 0; i < 30; i++ {
		content, calls, status := s.step(ctx)
		if ctx.Err() != nil {
			return "", errors.New("stopped by the user")
		}
		if status != "" {
			return "", errors.New("the helper could not finish (" + status + ")")
		}
		if strings.TrimSpace(content) != "" {
			last = content
		}
		one := map[string]any{"role": "assistant", "content": content}
		if len(calls) == 0 {
			s.emit("result", "text", content)
			return "Helper report:\n" + content, nil
		}
		list := []map[string]any{}
		for _, c := range calls {
			list = append(list, map[string]any{"id": c.ID, "type": "function", "function": map[string]string{"name": c.Name, "arguments": c.Arguments}})
		}
		one["tool_calls"] = list
		msgs = append(msgs, one)
		for _, c := range calls {
			out := "Error: this tool is not available to the helper."
			if helperTools[c.Name] {
				out = s.runTool(ctx, c)
			}
			msgs = append(msgs, map[string]any{"role": "tool", "tool_call_id": c.ID, "content": out})
		}
	}
	return "The helper reached its step limit. What it had so far:\n" + last, nil
}

// Geçmiş bütçeyi aşınca eski bölüm sunucuda özetlenir ve tek bir mesajla değiştirilir; son mesajlar aynen kalır.
func (s *session) summarize(ctx context.Context) bool {
	k := -1
	for i := len(s.msgs) - 8; i > 0; i-- {
		if s.msgs[i]["role"] != "tool" {
			k = i
			break
		}
	}
	if k < 4 {
		return false
	}
	lastUser := ""
	for i := len(s.msgs) - 1; i >= 0; i-- {
		if s.msgs[i]["role"] == "user" {
			lastUser, _ = s.msgs[i]["content"].(string)
			break
		}
	}
	// Sunucu en çok 400 mesaj alır; fazlası baştan atılır.
	old := s.msgs[:k]
	if len(old) > 400 {
		old = old[len(old)-400:]
	}
	var out struct {
		Summary string `json:"summary"`
	}
	fmt.Println(dim(msg("summarizing")))
	if st, _ := s.api(ctx, "/api/code/summary", map[string]any{"messages": old}, &out, 6*time.Minute); st != 200 || strings.TrimSpace(out.Summary) == "" {
		return false
	}
	text := "[Summary of the earlier part of this session; the full messages were dropped to save space]\n" + out.Summary
	if r := []rune(lastUser); len(r) > 4000 {
		lastUser = string(r[:4000])
	}
	if lastUser != "" && !strings.HasPrefix(lastUser, "[Summary of the earlier part") {
		text += "\n\n[The user's latest request, word for word]\n" + lastUser
	}
	rest := s.msgs[k:]
	if rest[0]["role"] == "user" { // art arda iki kullanıcı mesajı olmasın
		c, _ := rest[0]["content"].(string)
		first := map[string]any{"role": "user", "content": text + "\n\n[Next message]\n" + c}
		s.msgs = append([]map[string]any{first}, rest[1:]...)
	} else {
		s.msgs = append([]map[string]any{{"role": "user", "content": text}}, rest...)
	}
	s.emit("notice", "text", msg("summarized"))
	fmt.Println(dim(msg("summarized")))
	return true
}
