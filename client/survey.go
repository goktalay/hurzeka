package main

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Proje dosyası görevi (/proje, sitedeki "Proje dosyasını oluştur ya da güncelle"): model klasörü kendi başına
// gezmesin diye taramayı program yapar ve sonucu istekle birlikte verir. Görev boyunca komut çalıştırılamaz ve
// HURZEKA.md dışında dosya değiştirilemez (bkz. runTool).

// Bir klasörü proje yapan dosyalar ve ne oldukları.
var projectMarks = map[string]string{
	"package.json": "Node.js", "go.mod": "Go", "pubspec.yaml": "Flutter/Dart", "Cargo.toml": "Rust", "pyproject.toml": "Python", "requirements.txt": "Python",
	"build.gradle": "Gradle", "build.gradle.kts": "Gradle", "settings.gradle": "Gradle", "settings.gradle.kts": "Gradle", "pom.xml": "Maven", "CMakeLists.txt": "CMake",
	"Makefile": "Make", "composer.json": "PHP", "Gemfile": "Ruby", "docker-compose.yml": "Docker Compose", "Dockerfile": "Docker", "platformio.ini": "PlatformIO",
}

func isInit(text string) bool {
	switch strings.ToLower(strings.TrimSpace(text)) {
	case "/init", "/proje":
		return true
	}
	return false
}

func head(path string, max int) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	if len(b) > max {
		b = append(b[:max], []byte("\n… (cut)")...)
	}
	return strings.TrimSpace(strings.ToValidUTF8(string(b), ""))
}

func (s *session) marksIn(dir string) (kinds []string, files []string) {
	list, _ := os.ReadDir(dir)
	seen := map[string]bool{}
	for _, e := range list {
		name := e.Name()
		kind, ok := projectMarks[name]
		if !ok && !e.IsDir() {
			switch strings.ToLower(filepath.Ext(name)) {
			case ".sln", ".csproj":
				kind, ok = ".NET", true
			case ".xcodeproj", ".xcworkspace":
				kind, ok = "Xcode", true
			}
		}
		if ok && !e.IsDir() {
			files = append(files, name)
			if !seen[kind] {
				seen[kind] = true
				kinds = append(kinds, kind)
			}
		}
	}
	return
}

// Klasörün taraması: ağaç (iki düzey), bulunan projeler, kök README ve tanım dosyalarının başı.
func (s *session) survey() string {
	var b strings.Builder
	rootKinds, rootFiles := s.marksIn(s.root)
	top, _ := os.ReadDir(s.root)
	var tree []string
	type proj struct {
		dir   string
		kinds []string
		files []string
	}
	var subs []proj
	nfiles := 0
	for _, e := range top {
		name := e.Name()
		if !e.IsDir() {
			nfiles++
			if len(tree) < 160 {
				tree = append(tree, name)
			}
			continue
		}
		if skipDirs[name] || strings.HasPrefix(name, ".") {
			if name == ".git" || name == ".github" || name == ".hurzeka" {
				tree = append(tree, name+"/")
			}
			continue
		}
		in, _ := os.ReadDir(filepath.Join(s.root, name))
		var kids []string
		for _, k := range in {
			if skipDirs[k.Name()] || strings.HasPrefix(k.Name(), ".") {
				continue
			}
			if len(kids) == 14 {
				kids = append(kids, fmt.Sprintf("… +%d", len(in)-14))
				break
			}
			if k.IsDir() {
				kids = append(kids, k.Name()+"/")
			} else {
				kids = append(kids, k.Name())
			}
		}
		if len(tree) < 160 {
			tree = append(tree, name+"/  → "+strings.Join(kids, ", "))
		}
		if kinds, files := s.marksIn(filepath.Join(s.root, name)); len(kinds) > 0 && len(subs) < 30 {
			subs = append(subs, proj{name, kinds, files})
		}
	}
	sort.Strings(tree)
	shape := "single project (the root itself)"
	switch {
	case len(top) == 0:
		shape = "empty folder"
	case len(rootKinds) == 0 && len(subs) > 1:
		shape = "workspace: several separate projects in subfolders, none at the root"
	case len(rootKinds) == 0 && len(subs) == 1:
		shape = "one project, in the subfolder " + subs[0].dir + "/"
	case len(rootKinds) == 0:
		shape = "no recognisable project definition file (plain files, documents or scripts)"
	case len(subs) > 0:
		shape = "a project at the root, with sub-projects/modules in subfolders"
	}
	fmt.Fprintf(&b, "Folder: %s\nShape: %s\n", filepath.Base(s.root), shape)
	if _, err := os.Stat(filepath.Join(s.root, ".git")); err == nil {
		b.WriteString("Git repository: yes\n")
	}
	if _, err := os.Stat(filepath.Join(s.root, notesFile)); err == nil {
		b.WriteString(notesFile + ": exists (its content is already in your context) → update it, keep what is still true\n")
	} else {
		b.WriteString(notesFile + ": does not exist → create it\n")
	}
	if len(rootKinds) > 0 {
		fmt.Fprintf(&b, "Root project: %s (%s)\n", strings.Join(rootKinds, ", "), strings.Join(rootFiles, ", "))
	}
	if len(subs) > 0 {
		b.WriteString("Projects in subfolders:\n")
		for _, p := range subs {
			fmt.Fprintf(&b, "- %s/: %s (%s)\n", p.dir, strings.Join(p.kinds, ", "), strings.Join(p.files, ", "))
		}
	}
	fmt.Fprintf(&b, "\nTop level (%d entries; folders show their first entries):\n%s\n", len(top), strings.Join(tree, "\n"))
	// İçerik: kök README ve tanım dosyaları; çalışma alanında her projenin tanım dosyasının başı.
	budget := 14_000
	add := func(rel string, max int) {
		if budget <= 0 {
			return
		}
		if max > budget {
			max = budget
		}
		if t := head(filepath.Join(s.root, rel), max); t != "" {
			budget -= len(t)
			fmt.Fprintf(&b, "\n--- %s ---\n%s\n", filepath.ToSlash(rel), t)
		}
	}
	for _, e := range top {
		if !e.IsDir() && strings.HasPrefix(strings.ToLower(e.Name()), "readme") {
			add(e.Name(), 3000)
			break
		}
	}
	for _, f := range rootFiles {
		add(f, 2500)
	}
	for _, p := range subs {
		for i, f := range p.files {
			if i < 2 {
				add(filepath.Join(p.dir, f), 1200)
			}
		}
	}
	return b.String()
}

// Görevin modele giden metni. İlk satır kullanıcıya gösterilen kısa başlıktır.
func (s *session) initPrompt() string {
	return msg("initShown") + "\n\n" + `[Task from the "project file" button. Write or update ` + notesFile + ` in the root of the working folder. The program already scanned the folder; the scan is below. Rely on it instead of exploring again.
Rules for this task:
- Commands, browser, web and helpers are switched off for this task. Use only read_file, list_dir and search, and only for what the scan does not answer (entry point, scripts, test setup). At most 8 more reads.
- Change no file other than ` + notesFile + `.
- Use what this conversation already established: decisions, commands that worked, rules the user gave.
- If the file exists: keep everything in it that is still true (especially rules the user wrote), correct what the scan contradicts, add what is missing. Do not rewrite it from scratch.
- Shape "workspace": write a workspace file: one line per project (folder, what it is, technology) and the shared rules. Do not document each project in depth and do not read into every project.
- Shape "empty folder" or "no recognisable project": write a minimal file that says so, with the section headings ready. Invent nothing.
- Content: what it is (2-3 sentences), folder layout (only the top-level parts that matter), build / run / test commands, rules to follow. Write a command only if you saw it in a definition file, script or README; otherwise write that it is not defined yet. No guesses, not even ones marked as guesses, and no remarks about what would usually work for that technology: for a project with no command defined, write only that none is defined yet. Under 60 lines.
- The rules section holds only rules that come from the project's own files, from the existing file or from what the user said in this conversation. Do not copy your own working instructions, general good practice or entries of your persistent memory that are not about this folder into it; if there are no such rules, write one line saying no rules are recorded yet.
- The file has only these sections: what it is, folder layout, commands, rules. Add no other section (no changelog, version log, document list, to-do list or notes about other files) unless the existing file already has it.
- The file describes the project. Things you could not determine go in your report to the user, not in the file.
- End with a short report to the user: which files you looked at, what you wrote or changed in ` + notesFile + `, and what you could not determine.]

<scan>
` + s.survey() + "</scan>"
}
