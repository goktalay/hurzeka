package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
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
	cfg     config
	root    string
	in      *bufio.Reader
	always  map[string]bool
	oneShot bool
	msgs    []map[string]any
	mu      sync.Mutex
	cancel  context.CancelFunc
	ctx     context.Context
	remote  *remote
}

const maxSteps = 60
const historyBudget = 180_000 // karakter; modelin okuyabildiğinin altında kalır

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

func (s *session) repl() {
	fmt.Printf("%s\n\n", fmt.Sprintf(msg("banner"), version, s.cfg.Name, s.root))
	for {
		fmt.Print(accent("› "))
		line, err := s.readLine()
		if err != nil {
			fmt.Println()
			return
		}
		for strings.HasSuffix(line, "\\") {
			fmt.Print(dim("  "))
			more, err := s.readLine()
			if err != nil {
				break
			}
			line = strings.TrimSuffix(line, "\\") + "\n" + more
		}
		line = strings.TrimSpace(line)
		switch strings.ToLower(line) {
		case "":
			continue
		case "/cikis", "/çıkış", "/exit", "/quit":
			return
		case "/yardim", "/yardım", "/help":
			fmt.Println(msg("commands"))
			continue
		case "/temizle", "/clear":
			s.msgs = nil
			fmt.Println(dim(msg("cleared")))
			continue
		}
		s.turn(line)
		fmt.Println()
	}
}

// Bir kullanıcı isteği: model araç istemeyi bırakana kadar adım adım sürer.
func (s *session) turn(text string) {
	start := len(s.msgs)
	s.msgs = append(s.msgs, map[string]any{"role": "user", "content": text})
	ctx, cancel := context.WithCancel(context.Background())
	s.setCancel(cancel)
	s.ctx = ctx
	defer func() { s.setCancel(nil); cancel() }()
	for step := 0; step < maxSteps; step++ {
		s.compact()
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
func (s *session) compact() {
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
	body, _ := json.Marshal(map[string]any{"messages": s.msgs, "env": map[string]string{"os": osName(), "shell": shellName(), "cwd": s.root}})
	req, _ := http.NewRequestWithContext(ctx, "POST", serverURL()+"/api/code/chat", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.cfg.Token)
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	r, err := client.Do(req)
	if err != nil {
		if ctx.Err() == nil {
			fmt.Println(red(msg("e_")))
			s.emit("notice", "text", msg("e_"))
		}
		return "", nil, "error"
	}
	defer r.Body.Close()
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
		case "think":
			if !thinking && !wrote {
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
				wrote = true
				content.WriteString(text)
				fmt.Print(text)
				s.emit("delta", "text", text)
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
			if s.oneShot {
				break
			}
			note := fmt.Sprintf(msg("tokens"), thousands(e.TokensIn+e.TokensOut))
			if e.Balance != nil {
				note += ", " + fmt.Sprintf(msg("balance"), thousands(*e.Balance))
			}
			defer fmt.Println(dim("  " + note))
			s.emit("notice", "text", note)
		}
	}
	if thinking {
		clearLine()
	}
	if wrote {
		fmt.Println()
	}
	if status == "" && sc.Err() != nil && ctx.Err() == nil {
		fmt.Println(red(msg("e_")))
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
