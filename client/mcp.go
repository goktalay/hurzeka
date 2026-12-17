package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// MCP (Model Context Protocol) desteği: üyenin tanımladığı MCP sunucularının araçları modele sunulur.
// Sunucular iki dosyadan okunur, biçim Claude'un kullandığıyla aynıdır ({"mcpServers": {...}}):
//   - <ayar klasörü>/hurzeka/mcp.json: her projede geçerli
//   - <proje>/.mcp.json: yalnızca o projede; içindeki komutlar bu bilgisayarda çalışacağı için ilk kullanımda onay istenir
// Yerel sunucular (command) standart giriş/çıkış üzerinden, uzak sunucular (url) HTTP üzerinden konuşur.

const (
	mcpMaxTools  = 40   // modele giden araç sayısı; fazlası bağlamı doldurur
	mcpMaxSchema = 6000 // bir aracın parametre şeması, karakter
	mcpMaxDesc   = 1000
)

type mcpConf struct {
	Command  string            `json:"command,omitempty"`
	Args     []string          `json:"args,omitempty"`
	Env      map[string]string `json:"env,omitempty"`
	Type     string            `json:"type,omitempty"`
	URL      string            `json:"url,omitempty"`
	Headers  map[string]string `json:"headers,omitempty"`
	Disabled bool              `json:"disabled,omitempty"`
}

type mcpFile struct {
	Servers map[string]mcpConf `json:"mcpServers"`
}

type mcpTool struct {
	full   string // modele giden ad: mcp__sunucu__araç
	name   string // sunucudaki ad
	server *mcpServer
	def    map[string]any
}

type mcpServer struct {
	name  string
	conf  mcpConf
	err   error
	tools int

	root string     // yerel sunucunun çalışma klasörü: süreç ölürse aynı yerde yeniden başlatılır
	rv   sync.Mutex // aynı anda tek yeniden başlatma

	mu      sync.Mutex
	next    int
	waiting map[int]chan rpcReply
	cmd     *exec.Cmd
	in      io.WriteCloser
	dead    chan struct{}
	session string // HTTP: sunucunun verdiği oturum kimliği
	proto   string
}

type rpcReply struct {
	Result json.RawMessage `json:"result"`
	Error  *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

type mcpHub struct {
	servers []*mcpServer
	tools   map[string]*mcpTool
	defs    []map[string]any
	skipped int
}

func mcpGlobalPath() string { return filepath.Join(filepath.Dir(configPath()), "mcp.json") }

func readMCP(p string) (mcpFile, []byte) {
	var f mcpFile
	b, err := os.ReadFile(p)
	if err == nil {
		_ = json.Unmarshal(b, &f)
	}
	return f, b
}

var mcpClean = regexp.MustCompile(`[^A-Za-z0-9_-]+`)

// Oturum başında bir kez: tanımlı sunuculara bağlanır ve araçlarını toplar. Sunucu yoksa hiçbir şey yapmaz.
func (s *session) startMCP() {
	if s.mcp != nil {
		return
	}
	confs := map[string]mcpConf{}
	global, _ := readMCP(mcpGlobalPath())
	for k, v := range global.Servers {
		confs[k] = v
	}
	for k, v := range agentMCP(s.agent) { // seçili ajanın araçları; kullanıcının kendi klasöründe olduğu için sorulmaz
		confs[k] = v
	}
	if local, raw := readMCP(filepath.Join(s.root, ".mcp.json")); len(local.Servers) > 0 && s.trustMCP(raw, local) {
		for k, v := range local.Servers {
			confs[k] = v
		}
	}
	hub := &mcpHub{tools: map[string]*mcpTool{}}
	s.mcp = hub
	names := []string{}
	for k, v := range confs {
		if !v.Disabled {
			names = append(names, k)
		}
	}
	if len(names) == 0 {
		return
	}
	sort.Strings(names)
	lists := make([][]mcpTool, len(names))
	var wg sync.WaitGroup
	for i, name := range names {
		srv := &mcpServer{name: name, conf: confs[name], waiting: map[int]chan rpcReply{}, dead: make(chan struct{})}
		hub.servers = append(hub.servers, srv)
		wg.Add(1)
		go func() {
			defer wg.Done()
			lists[i], srv.err = srv.connect(s.root)
			if srv.err != nil {
				srv.close()
			}
		}()
	}
	wg.Wait()
	for i, srv := range hub.servers {
		for _, t := range lists[i] {
			if len(hub.defs) >= mcpMaxTools {
				hub.skipped++
				continue
			}
			if _, dup := hub.tools[t.full]; dup {
				hub.skipped++
				continue
			}
			one := t
			hub.tools[t.full] = &one
			hub.defs = append(hub.defs, t.def)
			srv.tools++
		}
	}
	text := s.mcpStatus()
	fmt.Println(dim(text))
	s.emit("notice", "text", text)
}

func (s *session) mcpStatus() string {
	if s.mcp == nil || len(s.mcp.servers) == 0 {
		return fmt.Sprintf(msg("mcpNone"), mcpGlobalPath())
	}
	lines := []string{}
	for _, srv := range s.mcp.servers {
		if srv.err != nil {
			lines = append(lines, fmt.Sprintf(msg("mcpFail"), srv.name, srv.err))
		} else {
			lines = append(lines, fmt.Sprintf(msg("mcpOK"), srv.name, srv.tools))
		}
	}
	if s.mcp.skipped > 0 {
		lines = append(lines, fmt.Sprintf(msg("mcpSkipped"), s.mcp.skipped, mcpMaxTools))
	}
	return strings.Join(lines, "\n")
}

// Proje klasöründeki .mcp.json başkasından gelmiş olabilir: içeriği ilk kez görülüyorsa (ya da değiştiyse) onay istenir.
func (s *session) trustMCP(raw []byte, f mcpFile) bool {
	sum := sha256.Sum256(append([]byte(s.root+"\n"), raw...))
	key := hex.EncodeToString(sum[:])
	p := filepath.Join(filepath.Dir(configPath()), "mcp-onay.json")
	var known []string
	if b, err := os.ReadFile(p); err == nil {
		_ = json.Unmarshal(b, &known)
	}
	for _, k := range known {
		if k == key {
			return true
		}
	}
	lines := []string{}
	for name, c := range f.Servers {
		what := c.URL
		if c.Command != "" {
			what = strings.TrimSpace(c.Command + " " + strings.Join(c.Args, " "))
		}
		lines = append(lines, name+": "+what)
	}
	sort.Strings(lines)
	detail := strings.Join(lines, "\n")
	fmt.Println("\n" + accent("● .mcp.json"))
	show("  ", bold, detail, 20)
	// Onay bir isteğin dışında soruluyor: ekransız oturum kapanırsa bekleme de bitsin.
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if s.done != nil {
		go func() {
			select {
			case <-s.done:
				cancel()
			case <-ctx.Done():
			}
		}()
	}
	s.ctx = ctx
	s.setState("ask")
	defer s.setState("")
	if ok, _ := s.approve("mcp-config", msg("askMCPFile"), false, ".mcp.json", detail); !ok {
		return false
	}
	known = append(known, key)
	if len(known) > 200 {
		known = known[len(known)-200:]
	}
	if b, err := json.Marshal(known); err == nil {
		_ = os.MkdirAll(filepath.Dir(p), 0o700)
		_ = os.WriteFile(p, b, 0o600)
	}
	return true
}

func (s *session) closeMCP() {
	if s.mcp == nil {
		return
	}
	for _, srv := range s.mcp.servers {
		srv.close()
	}
}

// Modelin istediği MCP aracını çalıştırır. Araç başka bir programda ya da uzak bir serviste iş yapar: onay istenir.
func (s *session) runMCP(ctx context.Context, c call) string {
	var t *mcpTool
	if s.mcp != nil {
		t = s.mcp.tools[c.Name]
	}
	if t == nil {
		return "Error: this MCP tool is not connected in this session."
	}
	var a map[string]any
	if strings.TrimSpace(c.Arguments) != "" {
		if err := json.Unmarshal([]byte(c.Arguments), &a); err != nil {
			return "Error: arguments are not valid JSON."
		}
	}
	if a == nil {
		a = map[string]any{}
	}
	pretty, _ := json.MarshalIndent(a, "", "  ")
	title := t.server.name + " · " + t.name
	fmt.Println("\n" + accent("● "+title))
	show("  ", dim, string(pretty), 12)
	if ok, reason := s.approve("mcp:"+t.server.name, msg("askMCP"), true, title, string(pretty)); !ok {
		return declined(reason)
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	args := map[string]any{"name": t.name, "arguments": a}
	raw, err := t.server.request(ctx, "tools/call", args)
	if err != nil && t.server.down() { // süreç kapanmış: ayağa kaldırıp bir kez daha dene
		if rerr := t.server.revive(); rerr != nil {
			err = fmt.Errorf("the MCP server %q has stopped and could not be restarted: %v", t.server.name, rerr)
		} else {
			fmt.Println(dim("  " + msg("mcpAgain")))
			s.emit("notice", "text", msg("mcpAgain"))
			raw, err = t.server.request(ctx, "tools/call", args)
		}
	}
	if err != nil {
		fmt.Println(dim("  " + err.Error()))
		s.emit("result", "text", err.Error())
		return "Error: " + err.Error()
	}
	var res struct {
		Content []struct {
			Type     string `json:"type"`
			Text     string `json:"text"`
			MimeType string `json:"mimeType"`
			Resource struct {
				URI  string `json:"uri"`
				Text string `json:"text"`
			} `json:"resource"`
		} `json:"content"`
		Structured json.RawMessage `json:"structuredContent"`
		IsError    bool            `json:"isError"`
	}
	_ = json.Unmarshal(raw, &res)
	parts := []string{}
	for _, p := range res.Content {
		switch {
		case p.Type == "text":
			parts = append(parts, p.Text)
		case p.Type == "resource" && p.Resource.Text != "":
			parts = append(parts, p.Resource.Text)
		case p.Type == "resource":
			parts = append(parts, "[resource "+p.Resource.URI+"]")
		default:
			parts = append(parts, "["+p.Type+" "+p.MimeType+": not shown]")
		}
	}
	out := strings.ToValidUTF8(strings.Join(parts, "\n"), "?")
	if out == "" && len(res.Structured) > 0 {
		out = string(res.Structured)
	}
	if out == "" {
		out = "(empty result)"
	}
	short := strings.Split(out, "\n")
	if len(short) > 6 {
		short = append(short[:6], "…")
	}
	preview := strings.Join(short, "\n")
	if len(preview) > 600 {
		preview = preview[:600] + "…"
	}
	fmt.Println(dim("  " + strings.ReplaceAll(preview, "\n", "\n  ")))
	s.emit("result", "text", strings.ToValidUTF8(preview, "?"))
	if res.IsError {
		return "Error: " + clip(out)
	}
	return clip(out)
}

// Bağlanır, tanışır ve araç listesini alır.
func (m *mcpServer) connect(root string) ([]mcpTool, error) {
	if m.conf.Command != "" {
		m.root = root
		if err := m.spawn(); err != nil {
			return nil, err
		}
	} else if m.conf.URL == "" {
		return nil, errors.New("command or url is required")
	} else if m.conf.Type == "sse" {
		return nil, errors.New("the old SSE transport is not supported; use a streamable HTTP url")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := m.hello(ctx); err != nil {
		return nil, err
	}
	var tools []mcpTool
	cursor := ""
	for page := 0; page < 20; page++ {
		params := map[string]any{}
		if cursor != "" {
			params["cursor"] = cursor
		}
		raw, err := m.request(ctx, "tools/list", params)
		if err != nil {
			return nil, err
		}
		var list struct {
			Tools []struct {
				Name        string          `json:"name"`
				Description string          `json:"description"`
				InputSchema json.RawMessage `json:"inputSchema"`
			} `json:"tools"`
			Next string `json:"nextCursor"`
		}
		if err := json.Unmarshal(raw, &list); err != nil {
			return nil, err
		}
		for _, t := range list.Tools {
			var schema map[string]any
			if len(t.InputSchema) > mcpMaxSchema || json.Unmarshal(t.InputSchema, &schema) != nil || schema == nil {
				schema = map[string]any{"type": "object", "properties": map[string]any{}}
			}
			delete(schema, "$schema")
			full := "mcp__" + mcpClean.ReplaceAllString(m.name, "_") + "__" + mcpClean.ReplaceAllString(t.Name, "_")
			if len(full) > 64 {
				full = full[:64]
			}
			desc := strings.ToValidUTF8(t.Description, "?")
			if len(desc) > mcpMaxDesc {
				desc = strings.ToValidUTF8(desc[:mcpMaxDesc], "") + "…"
			}
			tools = append(tools, mcpTool{full: full, name: t.Name, server: m, def: map[string]any{"name": full, "description": desc, "parameters": schema}})
		}
		if cursor = list.Next; cursor == "" {
			break
		}
	}
	return tools, nil
}

// Yerel sunucunun sürecini başlatır. Çıktısını okuyan iş parçacığı, süreç bitince kendi dead kanalını kapatır.
func (m *mcpServer) spawn() error {
	expand := func(v string) string { return os.Expand(v, os.Getenv) }
	args := make([]string, len(m.conf.Args))
	for i, a := range m.conf.Args {
		args[i] = expand(a)
	}
	cmd := exec.Command(expand(m.conf.Command), args...)
	cmd.Dir = m.root
	cmd.Env = os.Environ()
	for k, v := range m.conf.Env {
		cmd.Env = append(cmd.Env, k+"="+expand(v))
	}
	hide(cmd)
	in, err := cmd.StdinPipe()
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	dead := make(chan struct{})
	m.mu.Lock()
	m.cmd, m.in, m.dead = cmd, in, dead
	m.mu.Unlock()
	go m.read(out, dead)
	return nil
}

// Tanışma: sürüm bildirilir ve sunucu hazır sayılır.
func (m *mcpServer) hello(ctx context.Context) error {
	raw, err := m.request(ctx, "initialize", map[string]any{"protocolVersion": "2025-06-18", "capabilities": map[string]any{},
		"clientInfo": map[string]string{"name": "hurzeka-code", "version": version}})
	if err != nil {
		return err
	}
	var init struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	_ = json.Unmarshal(raw, &init)
	m.mu.Lock()
	m.proto = init.ProtocolVersion
	m.mu.Unlock()
	return m.send(ctx, map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized"}, 0)
}

// Yerel sunucunun süreci bitmiş mi: kullanıcı ya da başka bir komut kapatmış olabilir.
func (m *mcpServer) down() bool {
	if m.conf.Command == "" {
		return false
	}
	m.mu.Lock()
	dead := m.dead
	m.mu.Unlock()
	select {
	case <-dead:
		return true
	default:
		return false
	}
}

// Ölen yerel sunucuyu yeniden başlatır: oturumun geri kalanı bozulmasın, araçlar yeniden çalışsın.
func (m *mcpServer) revive() error {
	if m.conf.Command == "" {
		return errors.New("this MCP server is not a local process")
	}
	m.rv.Lock()
	defer m.rv.Unlock()
	if !m.down() { // başka bir çağrı bizden önce ayağa kaldırmış
		return nil
	}
	m.close()
	if err := m.spawn(); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	return m.hello(ctx)
}

func (m *mcpServer) close() {
	m.mu.Lock()
	cmd, in := m.cmd, m.in
	m.cmd, m.in = nil, nil
	m.mu.Unlock()
	if cmd == nil {
		return
	}
	_ = in.Close() // çoğu sunucu girişi kapanınca kendiliğinden çıkar
	done := make(chan struct{})
	go func() { _ = cmd.Wait(); close(done) }()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		killTree(cmd)
	}
}

// Yerel sunucunun çıktısını okur: yanıtları bekleyene verir, sunucunun kendi isteklerini yanıtlar.
func (m *mcpServer) read(out io.Reader, dead chan struct{}) {
	defer close(dead)
	sc := bufio.NewScanner(out)
	sc.Buffer(make([]byte, 1<<16), 16<<20)
	for sc.Scan() {
		m.handle(sc.Bytes())
	}
}

func (m *mcpServer) handle(line []byte) {
	var msg struct {
		ID     json.RawMessage `json:"id"`
		Method string          `json:"method"`
		rpcReply
	}
	if json.Unmarshal(line, &msg) != nil {
		return
	}
	if msg.Method != "" {
		if len(msg.ID) == 0 || string(msg.ID) == "null" { // bildirim
			return
		}
		reply := map[string]any{"jsonrpc": "2.0", "id": msg.ID}
		if msg.Method == "ping" {
			reply["result"] = map[string]any{}
		} else {
			reply["error"] = map[string]any{"code": -32601, "message": "not supported"}
		}
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = m.send(ctx, reply, 0)
		return
	}
	var id int
	if json.Unmarshal(msg.ID, &id) != nil {
		return
	}
	m.mu.Lock()
	ch := m.waiting[id]
	delete(m.waiting, id)
	m.mu.Unlock()
	if ch != nil {
		ch <- msg.rpcReply
	}
}

func (m *mcpServer) request(ctx context.Context, method string, params any) (json.RawMessage, error) {
	m.mu.Lock()
	m.next++
	id := m.next
	ch := make(chan rpcReply, 1)
	m.waiting[id] = ch
	dead := m.dead
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		delete(m.waiting, id)
		m.mu.Unlock()
	}()
	if err := m.send(ctx, map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params}, id); err != nil {
		return nil, err
	}
	select {
	case r := <-ch:
		if r.Error != nil {
			return nil, fmt.Errorf("%s (%d)", r.Error.Message, r.Error.Code)
		}
		return r.Result, nil
	case <-dead:
		return nil, errors.New("the MCP server exited")
	case <-ctx.Done():
		if method != "initialize" { // sunucu boşuna çalışmasın
			c, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			_ = m.send(c, map[string]any{"jsonrpc": "2.0", "method": "notifications/cancelled", "params": map[string]any{"requestId": id}}, 0)
			cancel()
		}
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, errors.New("timed out")
		}
		return nil, errors.New("stopped by the user")
	}
}

// Bir iletiyi gönderir. Yerel sunucuda satır olarak yazılır; uzak sunucuda HTTP isteğidir ve yanıt aynı istekle döner.
func (m *mcpServer) send(ctx context.Context, msg map[string]any, id int) error {
	body, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	if m.conf.Command != "" {
		m.mu.Lock()
		defer m.mu.Unlock()
		if m.in == nil {
			return errors.New("the MCP server is not running")
		}
		_, err := m.in.Write(append(body, '\n'))
		return err
	}
	expand := func(v string) string { return os.Expand(v, os.Getenv) }
	req, err := http.NewRequestWithContext(ctx, "POST", expand(m.conf.URL), bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	for k, v := range m.conf.Headers {
		req.Header.Set(k, expand(v))
	}
	m.mu.Lock()
	if m.session != "" {
		req.Header.Set("Mcp-Session-Id", m.session)
	}
	if m.proto != "" {
		req.Header.Set("MCP-Protocol-Version", m.proto)
	}
	m.mu.Unlock()
	res, err := client.Do(req)
	if err != nil {
		return err
	}
	if v := res.Header.Get("Mcp-Session-Id"); v != "" {
		m.mu.Lock()
		m.session = v
		m.mu.Unlock()
	}
	if res.StatusCode >= 300 {
		raw, _ := io.ReadAll(io.LimitReader(res.Body, 300))
		res.Body.Close()
		return fmt.Errorf("HTTP %d %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}
	if id == 0 { // bildirim ya da yanıt: beklenen bir şey yok
		res.Body.Close()
		return nil
	}
	// Yanıt ya tek JSON ya da olay akışı olarak gelir; isteği bekleyen arka planda okunur.
	go func() {
		defer res.Body.Close()
		if strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") {
			sc := bufio.NewScanner(res.Body)
			sc.Buffer(make([]byte, 1<<16), 16<<20)
			for sc.Scan() {
				if line := sc.Text(); strings.HasPrefix(line, "data:") {
					m.handle([]byte(strings.TrimSpace(line[5:])))
				}
			}
		} else if raw, err := io.ReadAll(io.LimitReader(res.Body, 16<<20)); err == nil {
			m.handle(raw)
		}
		// Yanıt gelmeden akış bittiyse bekleyen takılı kalmasın.
		m.mu.Lock()
		ch := m.waiting[id]
		delete(m.waiting, id)
		m.mu.Unlock()
		if ch != nil {
			ch <- rpcReply{Error: &struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
			}{Code: 0, Message: "the MCP server closed the connection without an answer"}}
		}
	}()
	return nil
}

// "hurzeka mcp": tanımlı sunucuları listeler, ekler, siler. Her projede geçerli dosyaya yazar.
func mcpCommand(args []string) {
	p := mcpGlobalPath()
	f, _ := readMCP(p)
	if f.Servers == nil {
		f.Servers = map[string]mcpConf{}
	}
	save := func() {
		b, _ := json.MarshalIndent(f, "", "  ")
		_ = os.MkdirAll(filepath.Dir(p), 0o700)
		if err := os.WriteFile(p, append(b, '\n'), 0o600); err != nil {
			fail(err)
		}
	}
	switch {
	case len(args) >= 3 && (args[0] == "add" || args[0] == "ekle"):
		name := mcpClean.ReplaceAllString(args[1], "_")
		if strings.HasPrefix(args[2], "http://") || strings.HasPrefix(args[2], "https://") {
			f.Servers[name] = mcpConf{Type: "http", URL: args[2]}
		} else {
			f.Servers[name] = mcpConf{Command: args[2], Args: args[3:]}
		}
		save()
		fmt.Printf(msg("mcpAdded")+"\n", name, p)
	case len(args) == 2 && (args[0] == "remove" || args[0] == "sil"):
		if _, ok := f.Servers[args[1]]; !ok {
			fail(fmt.Errorf(msg("mcpUnknown"), args[1]))
		}
		delete(f.Servers, args[1])
		save()
		fmt.Printf(msg("mcpRemoved")+"\n", args[1])
	case len(args) >= 1 && (args[0] == "test" || args[0] == "dene"):
		// Tanımlı sunuculara bağlanıp araç sayısını yazar; ad verilirse yalnızca o sunucu denenir.
		names := []string{}
		for k := range f.Servers {
			if len(args) < 2 || args[1] == k {
				names = append(names, k)
			}
		}
		sort.Strings(names)
		root, _ := os.Getwd()
		bad := 0
		for _, k := range names {
			srv := &mcpServer{name: k, conf: f.Servers[k], waiting: map[int]chan rpcReply{}, dead: make(chan struct{})}
			tools, err := srv.connect(root)
			srv.close()
			if err != nil {
				bad++
				fmt.Printf(msg("mcpFail")+"\n", k, err)
			} else {
				fmt.Printf(msg("mcpOK")+"\n", k, len(tools))
			}
		}
		if bad > 0 {
			os.Exit(1)
		}
	case len(args) == 0 || args[0] == "list" || args[0] == "liste":
		names := []string{}
		for k := range f.Servers {
			names = append(names, k)
		}
		sort.Strings(names)
		for _, k := range names {
			c := f.Servers[k]
			what := c.URL
			if c.Command != "" {
				what = strings.TrimSpace(c.Command + " " + strings.Join(c.Args, " "))
			}
			fmt.Printf("%s: %s\n", k, what)
		}
		if len(names) == 0 {
			fmt.Printf(msg("mcpNone")+"\n", p)
		}
		fmt.Println(dim(msg("mcpUsage")))
	default:
		fmt.Println(msg("mcpUsage"))
	}
}
