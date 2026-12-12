package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func put(t *testing.T, root, rel, text string) {
	t.Helper()
	p := filepath.Join(root, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

// Tarama her klasör biçimini doğru adlandırmalı; görev sırasında yalnızca kökteki HURZEKA.md yazılabilmeli.
func TestSurveyShapes(t *testing.T) {
	cases := []struct {
		name  string
		files map[string]string
		want  []string
		not   []string
	}{
		{"boş", nil, []string{"Shape: empty folder", "does not exist"}, nil},
		{"tek proje", map[string]string{"package.json": `{"scripts":{"test":"x"}}`, "README.md": "# ad", "src/a.js": "", "node_modules/x/package.json": "{}"}, []string{"Shape: single project", "Root project: Node.js", "--- README.md ---", `"scripts"`}, []string{"node_modules"}},
		{"çalışma alanı", map[string]string{"viewonce/build.gradle": "x", "panel/package.json": "{}", "araclar/go.mod": "module a", "not.txt": "n"}, []string{"Shape: workspace", "- viewonce/: Gradle", "- panel/: Node.js", "- araclar/: Go", "--- panel/package.json ---"}, []string{"Root project"}},
		{"alt klasörde tek proje", map[string]string{"app/pubspec.yaml": "name: a"}, []string{"Shape: one project, in the subfolder app/"}, nil},
		{"projesiz", map[string]string{"a.txt": "x", "b.csv": "y"}, []string{"Shape: no recognisable project"}, nil},
		{"var olan dosya", map[string]string{"go.mod": "module a", "HURZEKA.md": "# kural"}, []string{"HURZEKA.md: exists", "Root project: Go"}, nil},
		{"kök ve modüller", map[string]string{"go.mod": "module a", "web/package.json": "{}"}, []string{"Shape: a project at the root, with sub-projects"}, nil},
	}
	for _, c := range cases {
		root := t.TempDir()
		for rel, text := range c.files {
			put(t, root, rel, text)
		}
		s := &session{root: root}
		out := s.survey()
		for _, w := range c.want {
			if !strings.Contains(out, w) {
				t.Errorf("%s: %q yok:\n%s", c.name, w, out)
			}
		}
		for _, w := range c.not {
			if strings.Contains(out, w) {
				t.Errorf("%s: %q olmamalı:\n%s", c.name, w, out)
			}
		}
	}
}

func TestSurveyIsBounded(t *testing.T) {
	root := t.TempDir()
	put(t, root, "README.md", strings.Repeat("uzun satır\n", 5000))
	for i := 0; i < 400; i++ {
		put(t, root, filepath.Join("p"+strings.Repeat("x", i%7)+string(rune('a'+i%26))+string(rune('a'+i/26)), "package.json"), strings.Repeat("{}", 2000))
	}
	if n := len((&session{root: root}).survey()); n > 60_000 {
		t.Fatalf("tarama çok büyük: %d", n)
	}
}

func TestInitToolLimits(t *testing.T) {
	root := t.TempDir()
	put(t, root, "src/a.go", "package a")
	s := &session{root: root, initing: true}
	for _, c := range []call{
		{Name: "run_command", Arguments: `{"command":"ls"}`},
		{Name: "browser", Arguments: `{}`},
		{Name: "delegate", Arguments: `{"task":"x"}`},
		{Name: "mcp__x__y", Arguments: `{}`},
		{Name: "write_file", Arguments: `{"path":"src/a.go","content":"x"}`},
		{Name: "write_file", Arguments: `{"path":"src/HURZEKA.md","content":"x"}`},
		{Name: "edit_file", Arguments: `{"path":"../HURZEKA.md","old":"a","new":"b"}`},
	} {
		if out := s.runTool(nil, c); !strings.HasPrefix(out, "Error:") {
			t.Errorf("%s %s reddedilmeliydi: %s", c.Name, c.Arguments, out)
		}
	}
	if b, _ := os.ReadFile(filepath.Join(root, "src", "a.go")); string(b) != "package a" {
		t.Fatal("dosya değişti")
	}
	if !isInit(" /Proje ") || !isInit("/init") || isInit("/proje ekle") {
		t.Fatal("komut tanıma")
	}
}

func TestLineDiff(t *testing.T) {
	for _, c := range []struct{ old, new, want string }{
		{"a\nb\nc\n", "a\nB\nc\n", "- b\n+ B"},
		{"a\nb", "a\nb\nc", "+ c"},
		{"a\nb\nc", "c", "- a\n- b"},
		{"x", "x", ""},
		{"1\n2\n3\n4", "0\n1\n3\n5", "+ 0\n- 2\n- 4\n+ 5"},
	} {
		if got := lineDiff(c.old, c.new); got != c.want {
			t.Errorf("%q -> %q: %q, beklenen %q", c.old, c.new, got, c.want)
		}
	}
}
