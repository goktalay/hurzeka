package main

import (
	_ "embed"
	"html"
	"strings"
	"time"
)

//go:embed splash.html
var splashPage string

//go:embed hurzeka.svg
var logoSVG string

// Açılış ekranı en az bu kadar görünür: site hemen hazır olsa da ekran titreyip geçmesin.
const splashMin = 1800 * time.Millisecond

// Açılış ekranı: uygulama penceresi açılır açılmaz gösterilir, site hazır olunca yerini ona bırakır.
// Sayfa kendi içinde tamdır (ağ gerekmez, betik çalıştırmaz); simge programla gelen çizimdir.
func splashHTML() string {
	logo := logoSVG[strings.Index(logoSVG, "<svg"):]
	// Gözler kırpışsın: gözlerin çizimleri kendi sınıfını alır.
	logo = strings.ReplaceAll(logo, `class="st1" d="M193.12`, `class="st1 eye" d="M193.12`)
	logo = strings.ReplaceAll(logo, `class="st1" d="M379.96`, `class="st1 eye" d="M379.96`)
	title := ""
	for i, r := range "Hürzeka" { // harfler sırayla belirir
		title += `<span style="animation-delay:` + []string{"0", ".05", ".1", ".15", ".2", ".25", ".3", ".35"}[min(i, 7)] + `s">` + string(r) + `</span>`
	}
	title += `<b><span style="animation-delay:.42s">Code</span></b>`
	lang := "tr"
	if english() {
		lang = "en"
	}
	p := strings.Replace(splashPage, `<h1 id="t" aria-label="Hürzeka Code"></h1>`, `<h1 aria-label="Hürzeka Code">`+title+`</h1>`, 1)
	return strings.NewReplacer("{{lang}}", lang, "{{logo}}", logo, "{{tag}}", html.EscapeString(msg("splashTag")), "{{ver}}", "v"+version).Replace(p)
}
