package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const outputCap = 30_000

var skipDirs = map[string]bool{".git": true, "node_modules": true, ".venv": true, "venv": true, "__pycache__": true, "dist": true, "build": true, "target": true, ".next": true, ".cache": true}

type args struct {
	Path       string   `json:"path"`
	Offset     int      `json:"offset"`
	Limit      int      `json:"limit"`
	Pattern    string   `json:"pattern"`
	Content    string   `json:"content"`
	Old        string   `json:"old"`
	New        string   `json:"new"`
	Command    string   `json:"command"`
	Timeout    int      `json:"timeout"`
	Action     string   `json:"action"`
	URL        string   `json:"url"`
	Expression string   `json:"expression"`
	Selector   string   `json:"selector"`
	Host       string   `json:"host"`
	User       string   `json:"user"`
	Port       int      `json:"port"`
	Password   string   `json:"password"`
	Intro      string   `json:"intro"`
	Steps      []step   `json:"steps"`
	Query      string   `json:"query"`
	Text       string   `json:"text"`
	ID         string   `json:"id"`
	Kill       bool     `json:"kill"`
	Task       string   `json:"task"`
	Background bool     `json:"background"`
	Tasks      taskList `json:"tasks"`
	Recap      string   `json:"recap"`
	Ask        string   `json:"ask"`
	Actions    []action `json:"actions"`
	Header     string   `json:"header"`
	Question   string   `json:"question"`
	Multi      bool     `json:"multi"`
	Options    []option `json:"options"`
}

// Soru kartındaki seçenek.
type option struct {
	Label string `json:"label"`
	Note  string `json:"note"`
}

// İş sonu kutusundaki düğme. kind: commit, pr, verify ya da reply (düz yanıt).
type action struct {
	Label string `json:"label"`
	Kind  string `json:"kind"`
}

// Görev listesinin bir adımı. state: todo, doing, done.
type step struct {
	Text  string `json:"text"`
	State string `json:"state"`
}

// Modelin görev listesini terminalde ve sitede gösterir; her çağrıda listenin tamamı gelir.
func (s *session) updatePlan(a args) (string, error) {
	if len(a.Steps) == 0 || len(a.Steps) > 12 {
		return "", errors.New("steps must hold 1 to 12 items")
	}
	fmt.Println("\n" + accent("● ") + bold(a.Intro))
	for i := range a.Steps {
		mark := "○"
		switch a.Steps[i].State {
		case "done":
			mark = "✓"
		case "doing":
			mark = "◐"
		default:
			a.Steps[i].State = "todo"
		}
		fmt.Println(dim("  "+mark+" ") + a.Steps[i].Text)
	}
	b, err := json.Marshal(map[string]any{"intro": a.Intro, "steps": a.Steps})
	if err != nil {
		return "", err
	}
	s.emit("plan", "text", string(b))
	return "Plan shown to the user. Continue with the work; call update_plan again when a step's state changes.", nil
}

// Soru kartı: modelin kullanıcıya sorduğu tek karar. Yanıt gelene kadar bekler; kullanıcı seçenek seçebilir ya da kendi yanıtını yazabilir.
func (s *session) askUser(a args) (string, error) {
	q := strings.TrimSpace(a.Question)
	if q == "" || len(a.Options) < 2 || len(a.Options) > 4 {
		return "", errors.New("question and 2 to 4 options are required")
	}
	head := strings.TrimSpace(a.Header)
	id := newID()
	var site chan answer
	if s.remote != nil {
		b, err := json.Marshal(map[string]any{"header": head, "question": q, "multi": a.Multi, "options": a.Options})
		if err != nil {
			return "", err
		}
		s.emitEvent(map[string]any{"type": "quiz", "id": id, "text": string(b)})
		site = s.remote.answers
	}
	s.setState("ask")
	fmt.Println()
	if head != "" {
		fmt.Println(accent("● ") + bold(head))
	}
	fmt.Println(bold(q))
	for i, o := range a.Options {
		line := fmt.Sprintf("  %d) ", i+1) + o.Label
		if n := strings.TrimSpace(o.Note); n != "" {
			line += dim("  " + n)
		}
		fmt.Println(line)
	}
	if s.lines == nil {
		fmt.Println(dim(msg("quizWait")))
	} else {
		fmt.Print(fmt.Sprintf(msg("quizPick"), len(a.Options)))
	}
	done := func(text string) (string, error) {
		s.setState("run")
		s.emit("answered", "id", id, "value", "yes", "text", text)
		return "The user answered: " + text, nil
	}
	// Seçenek numarası varsa onun etiketi, yoksa kullanıcının kendi yazdığı yanıt.
	pick := func(text string) string {
		if n, err := strconv.Atoi(strings.TrimSpace(text)); err == nil && n >= 1 && n <= len(a.Options) {
			return a.Options[n-1].Label
		}
		return strings.TrimSpace(text)
	}
	for {
		select {
		case l := <-s.lines:
			if l.err != nil {
				fmt.Println()
				return done(a.Options[0].Label)
			}
			if t := pick(l.text); t != "" {
				return done(t)
			}
			return done(a.Options[0].Label) // boş satır: ilk (önerilen) seçenek
		case an := <-site:
			if an.Ask != id {
				continue
			}
			t := pick(an.Value)
			if an.Value == "other" || t == "" {
				t = strings.TrimSpace(an.Text)
			}
			if t == "" {
				continue
			}
			if s.lines != nil {
				fmt.Print("\r")
			}
			fmt.Println(dim("  → " + t + " (" + msg("fromSite") + ")"))
			return done(t)
		case <-s.ctx.Done():
			s.setState("run")
			return "", errors.New("the user stopped before answering")
		}
	}
}

// İş sonu özeti: terminalde yazılır, sitede yazı kutusunun üstündeki kutuda gösterilir. Bilgisayarda hiçbir şey yapmaz.
func (s *session) wrapUp(a args) (string, error) {
	recap := strings.TrimSpace(a.Recap)
	if recap == "" {
		return "", errors.New("recap is required")
	}
	ask := strings.TrimSpace(a.Ask)
	if len(a.Actions) > 3 {
		a.Actions = a.Actions[:3]
	}
	fmt.Println("\n" + accent("● ") + recap)
	if ask != "" {
		fmt.Println(bold(ask))
		for _, x := range a.Actions {
			if strings.TrimSpace(x.Label) != "" {
				fmt.Println(dim("  · " + x.Label))
			}
		}
	}
	b, err := json.Marshal(map[string]any{"recap": recap, "ask": ask, "actions": a.Actions})
	if err != nil {
		return "", err
	}
	s.emit("wrap", "text", string(b))
	return "The end-of-work box is shown to the user. Write your closing message now; do not repeat the recap in it.", nil
}

// Yolu proje klasörüne göre çözer; bağlantılar izlendikten sonra da klasörün dışına çıkamaz.
func (s *session) resolve(p string) (string, error) {
	if p == "" {
		p = "."
	}
	if !filepath.IsAbs(p) {
		p = filepath.Join(s.root, p)
	}
	p = filepath.Clean(p)
	real := p
	for cur := p; ; cur = filepath.Dir(cur) {
		if r, err := filepath.EvalSymlinks(cur); err == nil {
			rest, _ := filepath.Rel(cur, p)
			real = filepath.Join(r, rest)
			break
		}
		if cur == filepath.Dir(cur) {
			break
		}
	}
	rel, err := filepath.Rel(s.root, real)
	if err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", errors.New("path is outside the project folder")
	}
	return real, nil
}

func (s *session) rel(p string) string {
	if r, err := filepath.Rel(s.root, p); err == nil {
		return filepath.ToSlash(r)
	}
	return p
}

func clip(text string) string {
	if len(text) <= outputCap {
		return text
	}
	head, tail := text[:outputCap/2], text[len(text)-outputCap/2:]
	for !utf8.ValidString(head) && len(head) > 0 {
		head = head[:len(head)-1]
	}
	for !utf8.ValidString(tail) && len(tail) > 0 {
		tail = tail[1:]
	}
	return head + fmt.Sprintf("\n[... %d characters left out ...]\n", len(text)-len(head)-len(tail)) + tail
}

func (s *session) runTool(ctx context.Context, c call) string {
	if strings.HasPrefix(c.Name, "mcp__") && s.initing {
		return "Error: this tool is switched off during the project file task."
	}
	if strings.HasPrefix(c.Name, "mcp__") {
		s.setState("run")
		return s.runMCP(ctx, c)
	}
	var a args
	if err := json.Unmarshal([]byte(c.Arguments), &a); err != nil {
		return "Error: arguments are not valid JSON."
	}
	var out string
	var err error
	s.setState("run")
	if s.initing { // proje dosyası görevi: yalnızca okuma ve HURZEKA.md
		switch c.Name {
		case "list_dir", "read_file", "search", "update_plan":
		case "write_file", "edit_file":
			root, _ := s.resolve(".")
			if p, err := s.resolve(a.Path); err != nil || p != filepath.Join(root, notesFile) {
				return "Error: during the project file task only " + notesFile + " in the folder root can be written."
			}
		default:
			return "Error: this tool is switched off during the project file task. Use read_file, list_dir or search, then write " + notesFile + "."
		}
	}
	switch c.Name {
	case "list_dir":
		fmt.Println(dim("● list_dir " + orDot(a.Path)))
		s.emit("tool", "text", "list_dir "+orDot(a.Path))
		out, err = s.listDir(a)
	case "read_file":
		fmt.Println(dim("● read_file " + a.Path))
		s.emit("tool", "text", "read_file "+a.Path)
		out, err = s.readFile(a)
	case "search":
		fmt.Println(dim("● search " + a.Pattern + " " + a.Path))
		s.emit("tool", "text", "search "+a.Pattern+" "+a.Path)
		out, err = s.search(ctx, a)
	case "write_file":
		out, err = s.writeFile(a)
	case "edit_file":
		out, err = s.editFile(a)
	case "update_plan":
		out, err = s.updatePlan(a)
	case "wrap_up":
		out, err = s.wrapUp(a)
	case "ask_user":
		out, err = s.askUser(a)
	case "run_command":
		out, err = s.runCommand(ctx, a)
	case "ssh":
		out, err = s.ssh(ctx, a)
	case "web_search":
		out, err = s.webSearch(ctx, a)
	case "web_fetch":
		out, err = s.webFetch(ctx, a)
	case "memory":
		out, err = s.memory(ctx, a)
	case "command_output":
		out, err = s.commandOutput(a)
	case "delegate":
		out, err = s.delegate(ctx, a)
	case "browser":
		// Bir istekte tarayıcı sınırlı sayıda kullanılır: model sayfayı durmadan denemeye dalmasın.
		if s.browses++; s.browses > maxBrowses && a.Action != "close" {
			return "Error: the browser has already been used " + strconv.Itoa(maxBrowses) + " times for this request. Stop testing in the browser now and tell the user what you did and what you checked. They can ask for more testing."
		}
		out, err = s.browse(ctx, a)
	default:
		return "Error: unknown tool."
	}
	if err != nil {
		fmt.Println(dim("  " + err.Error()))
		s.emit("result", "text", err.Error())
		return "Error: " + err.Error()
	}
	return clip(out)
}

func orDot(p string) string {
	if p == "" {
		return "."
	}
	return p
}

func (s *session) listDir(a args) (string, error) {
	p, err := s.resolve(a.Path)
	if err != nil {
		return "", err
	}
	entries, err := os.ReadDir(p)
	if err != nil {
		return "", errors.New("cannot read directory: " + s.rel(p))
	}
	var b strings.Builder
	for i, e := range entries {
		if i == 500 {
			fmt.Fprintf(&b, "[... %d more entries]\n", len(entries)-500)
			break
		}
		if e.IsDir() {
			b.WriteString(e.Name() + "/\n")
		} else if info, err := e.Info(); err == nil {
			fmt.Fprintf(&b, "%s  (%d bytes)\n", e.Name(), info.Size())
		}
	}
	if b.Len() == 0 {
		return "(empty directory)", nil
	}
	return b.String(), nil
}

func readText(p string) (string, error) {
	st, err := os.Stat(p)
	if err != nil {
		return "", errors.New("file not found")
	}
	if st.IsDir() {
		return "", errors.New("this is a directory; use list_dir")
	}
	if st.Size() > 5<<20 {
		return "", errors.New("file is larger than 5 MB")
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return "", errors.New("cannot read file")
	}
	if bytes.IndexByte(b[:min(len(b), 8000)], 0) >= 0 {
		return "", errors.New("binary file")
	}
	return string(b), nil
}

func (s *session) readFile(a args) (string, error) {
	p, err := s.resolve(a.Path)
	if err != nil {
		return "", err
	}
	text, err := readText(p)
	if err != nil {
		return "", err
	}
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	from, limit := max(a.Offset, 1), a.Limit
	if limit <= 0 {
		limit = 400
	}
	limit = min(limit, 2000)
	if from > len(lines) {
		return "", fmt.Errorf("file has only %d lines", len(lines))
	}
	to := min(from-1+limit, len(lines))
	var b strings.Builder
	for i := from - 1; i < to; i++ {
		line := lines[i]
		if len(line) > 2000 {
			line = line[:2000] + " [line shortened]"
		}
		fmt.Fprintf(&b, "%d\t%s\n", i+1, line)
	}
	if to < len(lines) {
		fmt.Fprintf(&b, "[lines %d-%d of %d; read more with offset=%d]\n", from, to, len(lines), to+1)
	}
	return b.String(), nil
}

func (s *session) search(ctx context.Context, a args) (string, error) {
	re, err := regexp.Compile(a.Pattern)
	if err != nil {
		return "", errors.New("invalid regular expression: " + err.Error())
	}
	start, err := s.resolve(a.Path)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	found, files := 0, 0
	_ = filepath.WalkDir(start, func(p string, d fs.DirEntry, err error) error {
		if err != nil || ctx.Err() != nil || found >= 200 || files >= 20000 {
			if ctx.Err() != nil || found >= 200 || files >= 20000 {
				return filepath.SkipAll
			}
			return nil
		}
		if d.IsDir() {
			if p != start && skipDirs[d.Name()] {
				return filepath.SkipDir
			}
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		files++
		if info, err := d.Info(); err != nil || info.Size() > 1<<20 {
			return nil
		}
		raw, err := os.ReadFile(p)
		if err != nil || bytes.IndexByte(raw[:min(len(raw), 8000)], 0) >= 0 || !re.Match(raw) {
			return nil
		}
		for i, line := range strings.Split(string(raw), "\n") {
			if found >= 200 {
				break
			}
			if re.MatchString(line) {
				line = strings.TrimRight(line, "\r")
				if len(line) > 300 {
					line = line[:300] + "…"
				}
				fmt.Fprintf(&b, "%s:%d: %s\n", s.rel(p), i+1, line)
				found++
			}
		}
		return nil
	})
	if found == 0 {
		return "No matches.", nil
	}
	if found >= 200 {
		b.WriteString("[first 200 matches; narrow the pattern or path]\n")
	}
	return b.String(), nil
}

// Onay ister: terminalden ya da, uzaktan kontrol açıksa, siteden; hangisi önce yanıtlarsa o geçerlidir.
// Kullanıcı başka bir şey yazarsa bu ret sayılır ve yazdığı modele iletilir. Yanıt gelene ya da durdurulana kadar hiçbir şey çalışmaz.
func (s *session) approve(kind, question string, allowAlways bool, title, detail string) (bool, string) {
	// Plan modunda hiçbir şey değiştirilmez: model yalnızca okur ve planını yazar.
	if s.plan.Load() {
		return false, "Plan mode is on: nothing may be changed or run. Read what you need, then write your plan and stop; the user will approve it and switch modes."
	}
	risk := riskCode(s.root, kind, detail)
	if risk != "" {
		allowAlways = false // riskli iş tek seferlik onaylanır
	}
	if s.auto.Load() || (risk == "" && (s.always[kind] || (kind == "files" && s.edits.Load()))) {
		if risk != "" {
			fmt.Println(red(msg("risk" + risk)))
		}
		if kind == "run" || strings.HasPrefix(kind, "ssh") { // sorulmadan çalışan komutun kendisi de satırda görünsün
			line, _, _ := strings.Cut(strings.TrimPrefix(detail, "$ "), "\n")
			if r := []rune(line); len(r) > 200 {
				line = string(r[:200]) + "…"
			}
			title += " " + line
		}
		s.emit("tool", "text", title)
		if kind == "files" { // sorulmadan yapılan değişiklik de sitede görülsün
			s.emit("result", "text", detail)
		}
		return true, ""
	}
	id := newID()
	var site chan answer
	if s.remote != nil {
		e := map[string]any{"type": "ask", "id": id, "kind": kind, "title": title, "text": detail}
		if risk != "" {
			e["risk"] = risk
		}
		if allowAlways {
			e["always"] = true
		}
		s.emitEvent(e)
		site = s.remote.answers
	}
	s.setState("ask")
	if risk != "" {
		fmt.Println(red(msg("risk" + risk)))
	}
	if s.lines == nil {
		fmt.Println(bold(question) + " " + dim(msg("remoteWait")))
	} else {
		fmt.Print(bold(question) + " " + msg("choices"))
	}
	done := func(value, reason string) (bool, string) {
		s.setState("run")
		if value == "always" && !allowAlways {
			value = "no"
		}
		s.emit("answered", "id", id, "value", value)
		if value == "always" {
			s.always[kind] = true
		}
		if value == "auto" {
			s.setAuto(true)
		}
		return value != "no", strings.TrimSpace(reason)
	}
	for {
		select {
		case l := <-s.lines:
			if l.err != nil {
				fmt.Println()
				return done("no", "")
			}
			switch strings.ToLower(strings.TrimSpace(l.text)) {
			case "e", "evet", "y", "yes":
				return done("yes", "")
			case "d", "daima", "a", "always":
				return done("always", "")
			case "o", "otomatik", "auto":
				return done("auto", "")
			case "h", "hayır", "hayir", "n", "no", "":
				return done("no", "")
			}
			return done("no", l.text)
		case a := <-site:
			if a.Ask != id {
				continue
			}
			value := a.Value
			if value != "yes" && value != "always" && value != "auto" {
				value = "no"
			}
			if s.lines != nil {
				fmt.Print("\r")
			}
			fmt.Println(dim("  → " + value + " (" + msg("fromSite") + ")"))
			return done(value, a.Text)
		case <-s.ctx.Done():
			return done("no", "")
		}
	}
}

func prefixed(prefix, text string) string {
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	if len(lines) > 400 {
		lines = append(lines[:400], fmt.Sprintf("[... %d more lines]", len(lines)-400))
	}
	return prefix + strings.Join(lines, "\n"+prefix)
}

func declined(reason string) string {
	if reason != "" {
		return "The user declined and said: " + reason
	}
	return "The user declined this. Do not retry it; ask what they want instead."
}

func show(prefix string, paint func(string) string, text string, limit int) {
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	for i, l := range lines {
		if i == limit {
			fmt.Println(dim("  " + fmt.Sprintf(msg("more"), len(lines)-limit)))
			break
		}
		fmt.Println(paint(prefix + strings.TrimRight(l, "\r")))
	}
}

func safeWrite(p, content string) error {
	mode := os.FileMode(0o644)
	if st, err := os.Stat(p); err == nil {
		mode = st.Mode().Perm()
	} else if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return errors.New("cannot create folder")
	}
	if err := os.WriteFile(p, []byte(content), mode); err != nil {
		return errors.New("cannot write file: " + err.Error())
	}
	return nil
}

func (s *session) writeFile(a args) (string, error) {
	p, err := s.resolve(a.Path)
	if err != nil {
		return "", err
	}
	if a.Path == "" || len(a.Content) > 2<<20 {
		return "", errors.New("path is required and content must be under 2 MB")
	}
	if st, err := os.Stat(p); err == nil && st.IsDir() {
		return "", errors.New("this is a directory")
	}
	n := strings.Count(a.Content, "\n") + 1
	fmt.Println("\n" + accent("● write_file ") + bold(s.rel(p)))
	// Var olan dosyanın üzerine yazılırken yalnızca değişen satırlar gösterilir: silinenler "- ", eklenenler "+ ".
	change := prefixed("+ ", a.Content)
	if old, err := readText(p); err == nil {
		fmt.Println(dim("  " + fmt.Sprintf(msg("overwrite"), strings.Count(old, "\n")+1, n)))
		if change = lineDiff(old, a.Content); change == "" {
			change = "  (" + s.rel(p) + ")"
		} else if !strings.Contains("\n"+change, "\n- ") { // yalnızca ekleme: dosyanın yeni olmadığı belli olsun
			change = "  …\n" + change
		}
	} else {
		fmt.Println(dim("  " + fmt.Sprintf(msg("newFile"), n)))
	}
	show("+ ", green, a.Content, 30)
	if ok, reason := s.approve("files", msg("askWrite"), true, "write_file "+s.rel(p), change); !ok {
		return declined(reason), nil
	}
	s.keep(p)
	if err := safeWrite(p, a.Content); err != nil {
		return "", err
	}
	return "Wrote " + s.rel(p), nil
}

func (s *session) editFile(a args) (string, error) {
	p, err := s.resolve(a.Path)
	if err != nil {
		return "", err
	}
	text, err := readText(p)
	if err != nil {
		return "", err
	}
	old, new := a.Old, a.New
	if old == "" {
		return "", errors.New("old must not be empty")
	}
	if strings.Count(text, old) == 0 && strings.Contains(text, "\r\n") {
		old, new = strings.ReplaceAll(strings.ReplaceAll(old, "\r\n", "\n"), "\n", "\r\n"), strings.ReplaceAll(strings.ReplaceAll(new, "\r\n", "\n"), "\n", "\r\n")
	}
	switch n := strings.Count(text, old); {
	case n == 0:
		return "", errors.New("old text was not found in the file; read the file again and copy it exactly")
	case n > 1:
		return "", fmt.Errorf("old text occurs %d times; include more surrounding lines so it is unique", n)
	}
	line := strings.Count(text[:strings.Index(text, old)], "\n") + 1
	fmt.Println("\n" + accent("● edit_file ") + bold(fmt.Sprintf("%s:%d", s.rel(p), line)))
	show("- ", red, old, 40)
	show("+ ", green, new, 40)
	if ok, reason := s.approve("files", msg("askEdit"), true, fmt.Sprintf("edit_file %s:%d", s.rel(p), line), prefixed("- ", old)+"\n"+prefixed("+ ", new)); !ok {
		return declined(reason), nil
	}
	s.keep(p)
	if err := safeWrite(p, strings.Replace(text, old, new, 1)); err != nil {
		return "", err
	}
	return fmt.Sprintf("Edited %s at line %d", s.rel(p), line), nil
}

type capped struct {
	bytes.Buffer
	dropped int
}

func (c *capped) Write(p []byte) (int, error) {
	n := len(p)
	if room := max(400_000-c.Len(), 0); room < n {
		c.dropped += n - room
		p = p[:room]
	}
	c.Buffer.Write(p)
	return n, nil
}

func (s *session) runCommand(ctx context.Context, a args) (string, error) {
	if strings.TrimSpace(a.Command) == "" {
		return "", errors.New("command is required")
	}
	fmt.Println("\n" + accent("● run_command"))
	show("  $ ", bold, a.Command, 20)
	// Komutlarda "hep evet" yoktur: her komut ayrı onaylanır.
	if ok, reason := s.approve("run", msg("askRun"), true, "run_command", "$ "+a.Command); !ok {
		return declined(reason), nil
	}
	if a.Background {
		return s.runBackground(a)
	}
	seconds := a.Timeout
	if seconds <= 0 {
		seconds = 120
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(min(seconds, 600))*time.Second)
	defer cancel()
	cmd := shellCommand(ctx, a.Command)
	cmd.Dir = s.root
	out := &capped{}
	cmd.Stdout, cmd.Stderr = out, out
	cmd.WaitDelay = 3 * time.Second
	err := cmd.Run()
	text := strings.ToValidUTF8(out.String(), "?")
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	for i, l := range lines[max(0, len(lines)-12):] {
		if i == 0 && len(lines) > 12 {
			fmt.Println(dim("  …"))
		}
		if len(l) > 200 {
			l = l[:200] + "…"
		}
		fmt.Println(dim("  " + l))
	}
	status := "exit code 0"
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		status = fmt.Sprintf("stopped: timed out after %d seconds", min(seconds, 600))
	} else if ctx.Err() != nil {
		status = "stopped by the user"
	} else if err != nil {
		var ee interface{ ExitCode() int }
		if errors.As(err, &ee) {
			status = fmt.Sprintf("exit code %d", ee.ExitCode())
		} else {
			status = "could not start: " + err.Error()
		}
	}
	fmt.Println(dim("  [" + status + "]"))
	s.emit("result", "text", strings.Join(lines[max(0, len(lines)-30):], "\n")+"\n["+status+"]")
	if text == "" {
		text = "(no output)"
	}
	return text + "\n[" + status + "]", nil
}

// İki metnin satır farkı: değişmeyen satırlar atılır, silinenler "- ", eklenenler "+ " ile yazılır.
// Ortak baş ve son kırpılır; kalan kısım küçükse en uzun ortak alt dizi ile, büyükse toptan (önce silinenler, sonra eklenenler) verilir.
func lineDiff(old, new string) string {
	a, b := strings.Split(strings.TrimRight(old, "\n"), "\n"), strings.Split(strings.TrimRight(new, "\n"), "\n")
	for len(a) > 0 && len(b) > 0 && a[0] == b[0] {
		a, b = a[1:], b[1:]
	}
	for len(a) > 0 && len(b) > 0 && a[len(a)-1] == b[len(b)-1] {
		a, b = a[:len(a)-1], b[:len(b)-1]
	}
	var out []string
	if len(a)*len(b) > 4_000_000 {
		for _, l := range a {
			out = append(out, "- "+l)
		}
		for _, l := range b {
			out = append(out, "+ "+l)
		}
		return strings.Join(out, "\n")
	}
	lcs := make([][]int32, len(a)+1)
	for i := range lcs {
		lcs[i] = make([]int32, len(b)+1)
	}
	for i := len(a) - 1; i >= 0; i-- {
		for j := len(b) - 1; j >= 0; j-- {
			if a[i] == b[j] {
				lcs[i][j] = lcs[i+1][j+1] + 1
			} else if lcs[i+1][j] >= lcs[i][j+1] {
				lcs[i][j] = lcs[i+1][j]
			} else {
				lcs[i][j] = lcs[i][j+1]
			}
		}
	}
	i, j := 0, 0
	for i < len(a) || j < len(b) {
		switch {
		case i < len(a) && j < len(b) && a[i] == b[j]:
			i, j = i+1, j+1
		case j < len(b) && (i == len(a) || lcs[i][j+1] > lcs[i+1][j]):
			out = append(out, "+ "+b[j])
			j++
		default:
			out = append(out, "- "+a[i])
			i++
		}
	}
	return strings.Join(out, "\n")
}
