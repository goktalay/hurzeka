package main

import (
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Ajan: kullanıcının yapılandırma klasöründeki agents/<ad> klasörü. Bir ajanı ajan yapan üç dosyadır:
//
//	agent.md      — ajanın kuralları; her isteğe, proje kurallarından önce eklenir
//	commands/*.md — hazır istekler; /ad yazınca çalışır (projedeki aynı adlı komut önceliklidir)
//	mcp.json      — ajanın MCP sunucuları, .mcp.json ile aynı biçimde
//
// Üçü de isteğe bağlıdır; yalnızca kuralı olan bir klasör de geçerli bir ajandır. Klasör kullanıcının
// kendi yapılandırmasında olduğu için MCP sunucuları için ayrıca onay sorulmaz (genel ayardaki gibi).
const agentRulesFile = "agent.md"

func agentsDir() string { return filepath.Join(filepath.Dir(configPath()), "agents") }

// Ad bir klasör adıdır: yol ayracı, gizli klasör ve denetim karakteri olmaz.
func validAgent(name string) bool {
	if name == "" || len(name) > 40 || strings.HasPrefix(name, ".") || strings.ContainsAny(name, `/\:`) {
		return false
	}
	for _, r := range name {
		if r < 0x20 {
			return false
		}
	}
	return true
}

func agentDir(name string) string {
	if !validAgent(name) {
		return ""
	}
	return filepath.Join(agentsDir(), name)
}

// Kurulu ajanlar, ada göre sıralı.
func agentNames() []string {
	out := []string{} // ajan klasörü yoksa da boş liste: sunucuya null gitmemeli
	list, err := os.ReadDir(agentsDir())
	if err != nil {
		return out
	}
	for _, e := range list {
		if e.IsDir() && validAgent(e.Name()) {
			out = append(out, e.Name())
			if len(out) == 40 {
				break
			}
		}
	}
	sort.Strings(out)
	return out
}

// Ajanın kuralları; ajan yoksa ya da dosyası yoksa boş.
func agentRules(name string) string {
	d := agentDir(name)
	if d == "" {
		return ""
	}
	b, _ := os.ReadFile(filepath.Join(d, agentRulesFile))
	if len(b) > 24_000 {
		b = b[:24_000]
	}
	return strings.ToValidUTF8(string(b), "")
}

// Ajanın hazır komut dosyasının yolu; ajan ya da komut yoksa boş.
func agentCommand(name, cmd string) string {
	d := agentDir(name)
	if d == "" || !validAgent(cmd) || strings.ContainsAny(cmd, ".") {
		return ""
	}
	p := filepath.Join(d, "commands", cmd+".md")
	if st, err := os.Stat(p); err != nil || st.IsDir() {
		return ""
	}
	return p
}

// Ajanın hazır komutlarının adları, sıralı; site "/" menüsünde bunları da gösterir.
func agentCommandNames(name string) []string {
	d := agentDir(name)
	if d == "" {
		return nil
	}
	list, err := os.ReadDir(filepath.Join(d, "commands"))
	if err != nil {
		return nil
	}
	out := []string{}
	for _, e := range list {
		if n := strings.TrimSuffix(e.Name(), ".md"); !e.IsDir() && n != e.Name() && validAgent(n) && !strings.Contains(n, ",") {
			out = append(out, n)
			if len(out) == 40 {
				break
			}
		}
	}
	sort.Strings(out)
	return out
}

// Ajanın MCP sunucuları.
func agentMCP(name string) map[string]mcpConf {
	d := agentDir(name)
	if d == "" {
		return nil
	}
	f, _ := readMCP(filepath.Join(d, "mcp.json"))
	return f.Servers
}

// /ajan: ad verilmezse durumu ve listeyi yazar, "yok" kapatır, ad verilirse o ajana geçer.
func (s *session) pickAgent(name string) {
	switch {
	case name == "":
		if s.agent == "" {
			fmt.Println(dim(msg("agentNone")))
		} else {
			fmt.Println(dim(fmt.Sprintf(msg("agentNow"), s.agent)))
		}
		fmt.Println(dim(msg(map[bool]string{true: "agentPinned", false: "agentAutoOn"}[s.pinned])))
		if list := agentNames(); len(list) > 0 {
			fmt.Println(dim(fmt.Sprintf(msg("agentList"), strings.Join(list, ", "))))
		} else {
			fmt.Println(dim(fmt.Sprintf(msg("agentEmpty"), agentsDir())))
		}
	case name == "oto" || name == "auto":
		s.pinned = false
		fmt.Println(dim(msg("agentAutoOn")))
	case name == "yok" || name == "none" || name == "kapat":
		s.pinned = true
		s.setAgent("")
		fmt.Println(dim(msg("agentOff")))
	case agentDir(name) == "" || !isDir(agentDir(name)):
		fmt.Println(red(fmt.Sprintf(msg("agentUnknown"), name)))
	default:
		s.pinned = true
		s.setAgent(name)
		fmt.Println(dim(fmt.Sprintf(msg("agentNow"), name)))
		if agentRules(name) == "" {
			fmt.Println(dim(fmt.Sprintf(msg("agentNoRules"), agentRulesFile)))
		}
	}
}

func isDir(p string) bool {
	st, err := os.Stat(p)
	return err == nil && st.IsDir()
}

// Ajanı değiştirir: kuralları ve hazır komutları bundan sonra o ajanın olur, MCP sunucuları yeniden kurulur.
func (s *session) setAgent(name string) {
	if s.agent == name {
		return
	}
	s.agent = name
	if s.mcp != nil { // araçlar ajana göre değişir: bağlı sunucular kapanır, yenileri açılır
		s.closeMCP()
		s.mcp = nil
		s.startMCP()
	}
	s.dirty.Store(true)
	s.save()
	s.emit("notice", "text", strings.TrimSpace(fmt.Sprintf(msg("agentNow"), name)))
}

// --- Ajanı kendi seçmesi ---------------------------------------------------
//
// Kullanıcı ajan seçmez: her isteğin başında istek metni kurulu ajanların anahtar
// kelimeleriyle karşılaştırılır, en çok tutan ajan kendiliğinden devreye girer.
// Anahtar kelimeler agent.md içindeki "Ne zaman:" (ya da "When:") satırından gelir;
// o satır yoksa ajanın adı, hazır komutları ve MCP sunucularının adları kullanılır.
// /ajan ile elle seçilirse o oturumda otomatik seçim durur.

// Türkçe büyük harfleri de doğru küçültür: İ→i, I→ı.
func foldTR(s string) string {
	r := strings.NewReplacer("İ", "i", "I", "ı", "Ş", "ş", "Ğ", "ğ", "Ü", "ü", "Ö", "ö", "Ç", "ç")
	return strings.ToLower(r.Replace(s))
}

// Ajanın anahtar kelimeleri, hepsi küçük harf.
func agentKeys(name string) []string {
	seen := map[string]bool{}
	var out []string
	add := func(k string) {
		k = strings.TrimSpace(foldTR(k))
		if len([]rune(k)) >= 3 && !seen[k] {
			seen[k] = true
			out = append(out, k)
		}
	}
	add(name)
	for _, line := range strings.Split(agentRules(name), "\n") {
		l := strings.TrimSpace(strings.TrimLeft(line, "#*- "))
		for _, p := range []string{"ne zaman:", "when:"} {
			if rest, ok := strings.CutPrefix(foldTR(l), p); ok {
				for _, k := range strings.Split(rest, ",") {
					add(k)
				}
			}
		}
	}
	for _, c := range agentCommandNames(name) {
		add(c)
	}
	for k := range agentMCP(name) {
		add(k)
	}
	return out
}

// İstek metnine en çok uyan ajan; hiçbiri tutmazsa boş. Ajanın kendi adı daha ağır sayılır.
func autoAgent(text string) string {
	low := foldTR(text)
	best, score := "", 0
	for _, name := range agentNames() {
		n := 0
		for _, k := range agentKeys(name) {
			if strings.Contains(low, k) {
				if k == foldTR(name) {
					n += 3
				} else {
					n++
				}
			}
		}
		if n > score {
			best, score = name, n
		}
	}
	return best
}

// Her isteğin başında çağrılır: uygun ajan varsa ona geçilir. Elle seçim yapılmışsa dokunulmaz.
func (s *session) autoPick(text string) {
	if s.pinned || strings.TrimSpace(text) == "" {
		return
	}
	if a := autoAgent(text); a != "" && a != s.agent {
		s.setAgent(a)
		fmt.Println(dim(fmt.Sprintf(msg("agentAuto"), a)))
	}
}
