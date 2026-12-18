//go:build ui

package main

// Programın kendi penceresi. Siteyi bir tarayıcı bileşeninde göstermek yerine arayüzü kendi çizer:
// internete, WebView2'ye ve sertifika zincirine bağlı değildir, oturumun akışını doğrudan okur.

import (
	"encoding/json"
	"fmt"
	"image/color"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"gioui.org/app"
	"gioui.org/font/gofont"
	"gioui.org/layout"
	"gioui.org/op"
	gclip "gioui.org/op/clip"
	gpaint "gioui.org/op/paint"
	"gioui.org/text"
	"gioui.org/unit"
	"gioui.org/widget"
	"gioui.org/widget/material"
)

const haveUI = true

// Ekranda bir blok: kullanıcı isteği, modelin yanıtı, araç satırı, not ya da bekleyen bir soru.
type uiBlock struct {
	kind  string // user, text, tool, note, ask, quiz
	text  string
	id    string // ask/quiz: yanıtın hangi soruya ait olduğu
	risk  string
	can   []string // seçenek değerleri (ask: yes/always/auto/no, quiz: seçenek numarası)
	label []string // seçeneklerin yazısı
	done  string   // yanıtlandıysa seçilen yazı
	btn   []widget.Clickable
}

type uiSession struct {
	root   string
	after  int
	blocks []*uiBlock
	list   layout.List
	ed     widget.Editor
	send   widget.Clickable
	stop   widget.Clickable
	tab    widget.Clickable
	watch  bool // akışı okuyan iş parçacığı çalışıyor
}

type ui struct {
	h  *host
	w  *app.Window
	th *material.Theme

	mu   sync.Mutex
	ses  map[string]*uiSession
	sel  string
	bar  layout.List
	newS widget.Clickable
	pick widget.Clickable

	dev    device // eşleşme kodu (giriş yapılmamışsa)
	devErr string
	linked bool
}

var theUI *ui

// Pencereyi açar ve kapanana kadar bekler. app.Main() ana iş parçacığında kalmalı.
func runUI(h *host) {
	u := &ui{h: h, ses: map[string]*uiSession{}, linked: h.cfg.Token != ""}
	u.th = material.NewTheme()
	u.th.Shaper = text.NewShaper(text.WithCollection(gofont.Collection()))
	u.bar.Axis = layout.Vertical
	theUI = u
	go func() {
		w := new(app.Window)
		w.Option(app.Title("Hürzeka Code"), app.Size(unit.Dp(1180), unit.Dp(780)))
		u.w = w
		if !u.linked {
			go u.link()
		}
		go u.follow()
		var ops op.Ops
		for {
			switch e := w.Event().(type) {
			case app.DestroyEvent:
				if e.Err != nil {
					fmt.Fprintln(os.Stderr, "pencere:", e.Err)
				}
				os.Exit(0)
			case app.FrameEvent:
				gtx := app.NewContext(&ops, e)
				u.draw(gtx)
				e.Frame(gtx.Ops)
			default:
				u.view(e)
			}
		}
	}()
	app.Main()
}

// Giriş: siteden eşleşme kodu alınır, kullanıcı kodu girince bağlantı kurulur.
func (u *ui) link() {
	d, err := deviceStart()
	u.mu.Lock()
	u.dev, u.devErr = d, ""
	if err != nil {
		u.devErr = err.Error()
	}
	u.mu.Unlock()
	u.redraw()
	if err != nil {
		return
	}
	c, err := deviceWait(d, func() { u.redraw() })
	u.mu.Lock()
	if err != nil {
		u.devErr = err.Error()
	} else {
		u.h.cfg, u.linked = c, true
	}
	u.mu.Unlock()
	u.redraw()
}

func (u *ui) redraw() {
	if u.w != nil {
		u.w.Invalidate()
	}
}

// Açık oturumları izler: yeni oturum açıldığında akışını okumaya başlar.
func (u *ui) follow() {
	for {
		u.h.mu.Lock()
		live := make(map[string]*session, len(u.h.live))
		for k, v := range u.h.live {
			live[k] = v
		}
		u.h.mu.Unlock()
		u.mu.Lock()
		for root, s := range live {
			us := u.ses[root]
			if us == nil {
				us = &uiSession{root: root}
				us.list.Axis = layout.Vertical
				us.ed.Submit = false
				u.ses[root] = us
				if u.sel == "" {
					u.sel = root
				}
			}
			if !us.watch {
				us.watch = true
				go u.read(us, s)
			}
		}
		u.mu.Unlock()
		u.redraw()
		time.Sleep(time.Second)
	}
}

// Bir oturumun akışını okur ve bloklara çevirir.
func (u *ui) read(us *uiSession, s *session) {
	for {
		s.feed.wait(us.after, 20*time.Second)
		items, last := s.feed.since(us.after)
		if last == us.after {
			continue
		}
		u.mu.Lock()
		for _, e := range items {
			u.put(us, e)
		}
		us.after = last
		u.mu.Unlock()
		u.redraw()
	}
}

// Olayı ekrandaki bloklara yerleştirir. Arka arkaya gelen metin parçaları aynı bloğa eklenir.
func (u *ui) put(us *uiSession, e map[string]any) {
	kind, _ := e["type"].(string)
	txt, _ := e["text"].(string)
	add := func(b *uiBlock) { us.blocks = append(us.blocks, b) }
	last := func() *uiBlock {
		if n := len(us.blocks); n > 0 {
			return us.blocks[n-1]
		}
		return nil
	}
	switch kind {
	case "user":
		add(&uiBlock{kind: "user", text: txt})
	case "delta":
		if b := last(); b != nil && b.kind == "text" {
			b.text += txt
			return
		}
		add(&uiBlock{kind: "text", text: txt})
	case "tool", "result":
		line := strings.TrimSpace(txt)
		if i := strings.IndexByte(line, '\n'); i > 0 {
			line = line[:i] + " …"
		}
		if r := []rune(line); len(r) > 160 {
			line = string(r[:160]) + "…"
		}
		if line != "" {
			add(&uiBlock{kind: "tool", text: line})
		}
	case "notice", "think", "plan", "wrap", "undone":
		if s := strings.TrimSpace(txt); s != "" {
			add(&uiBlock{kind: "note", text: s})
		}
	case "ask":
		id, _ := e["id"].(string)
		title, _ := e["title"].(string)
		risk, _ := e["risk"].(string)
		b := &uiBlock{kind: "ask", id: id, risk: risk, text: strings.TrimSpace(title + "\n" + txt)}
		b.can, b.label = []string{"yes", "no"}, []string{msg("uiYes"), msg("uiNo")}
		if always, _ := e["always"].(bool); always {
			b.can = append(b.can, "always")
			b.label = append(b.label, msg("uiAlways"))
		}
		b.btn = make([]widget.Clickable, len(b.can))
		add(b)
	case "quiz":
		id, _ := e["id"].(string)
		var q struct {
			Header   string `json:"header"`
			Question string `json:"question"`
			Options  []struct {
				Label string `json:"label"`
				Note  string `json:"note"`
			} `json:"options"`
		}
		if json.Unmarshal([]byte(txt), &q) != nil {
			return
		}
		b := &uiBlock{kind: "quiz", id: id, text: strings.TrimSpace(q.Header + "\n" + q.Question)}
		for i, o := range q.Options {
			b.can = append(b.can, fmt.Sprint(i+1))
			b.label = append(b.label, o.Label)
		}
		b.btn = make([]widget.Clickable, len(b.can))
		add(b)
	case "answered":
		id, _ := e["id"].(string)
		for _, b := range us.blocks {
			if b.id == id && b.done == "" {
				v, _ := e["value"].(string)
				if t, _ := e["text"].(string); t != "" {
					v = t
				}
				b.done = v
			}
		}
	}
}

func (u *ui) session(root string) *session {
	u.h.mu.Lock()
	defer u.h.mu.Unlock()
	return u.h.live[root]
}

// Yazılan isteği oturuma gönderir.
func (u *ui) post(us *uiSession) {
	t := strings.TrimSpace(us.ed.Text())
	if t == "" {
		return
	}
	s := u.session(us.root)
	if s == nil {
		return
	}
	select {
	case s.inbox <- answer{Type: "message", Text: t}:
		us.ed.SetText("")
		s.setState("think")
	default:
	}
}

func (u *ui) answer(us *uiSession, b *uiBlock, i int) {
	s := u.session(us.root)
	if s == nil {
		return
	}
	select {
	case s.asked <- answer{Type: "answer", Ask: b.id, Value: b.can[i]}:
		b.done = b.label[i]
	default:
	}
}

func (u *ui) start(pick bool) {
	go func() {
		dir := u.h.dir()
		if pick || !isDir(dir) {
			d := pickFolder(msg("pickTitle"), dir)
			if d == "" {
				return
			}
			dir = d
			u.h.setDir(dir)
		}
		u.h.start(dir, "", nil, "")
	}()
}

// ——— çizim ———

// Arayüzün renkleri; 0xRRGGBB.
func rgb(v uint32) color.NRGBA {
	return color.NRGBA{R: uint8(v >> 16), G: uint8(v >> 8), B: uint8(v), A: 0xff}
}

var (
	colBg   = rgb(0x14161a)
	colCard = rgb(0x1c1f26)
	colLine = rgb(0x2a2f3a)
	colText = rgb(0xe6e8ee)
	colDim  = rgb(0x9aa3b2)
	colYou  = rgb(0x8ab4ff)
	colWarn = rgb(0xff9a6c)
)

func (u *ui) draw(gtx layout.Context) layout.Dimensions {
	gpaint.FillShape(gtx.Ops, colBg, gclip.Rect{Max: gtx.Constraints.Max}.Op())
	u.th.Palette.Fg = colText
	u.th.Palette.ContrastBg = colYou
	u.mu.Lock()
	defer u.mu.Unlock()
	if !u.linked {
		return u.drawLink(gtx)
	}
	return layout.Flex{Axis: layout.Vertical}.Layout(gtx,
		layout.Rigid(u.drawTop),
		layout.Flexed(1, func(gtx layout.Context) layout.Dimensions {
			return layout.Flex{Axis: layout.Horizontal}.Layout(gtx,
				layout.Rigid(u.drawSide),
				layout.Flexed(1, u.drawChat),
			)
		}),
	)
}

// Giriş ekranı: adres ve kod.
func (u *ui) drawLink(gtx layout.Context) layout.Dimensions {
	return layout.Center.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		return layout.Flex{Axis: layout.Vertical, Alignment: layout.Middle}.Layout(gtx,
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				t := material.H6(u.th, "Hürzeka Code")
				return t.Layout(gtx)
			}),
			layout.Rigid(layout.Spacer{Height: unit.Dp(12)}.Layout),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				if u.devErr != "" {
					l := material.Body1(u.th, u.devErr)
					l.Color = colWarn
					return l.Layout(gtx)
				}
				if u.dev.UserCode == "" {
					return material.Body1(u.th, msg("uiLinking")).Layout(gtx)
				}
				return material.Body1(u.th, fmt.Sprintf(msg("uiLinkNote"), u.dev.URL)).Layout(gtx)
			}),
			layout.Rigid(layout.Spacer{Height: unit.Dp(10)}.Layout),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				if u.dev.UserCode == "" {
					return layout.Dimensions{}
				}
				t := material.H4(u.th, u.dev.UserCode)
				t.Color = colYou
				return t.Layout(gtx)
			}),
		)
	})
}

func (u *ui) drawTop(gtx layout.Context) layout.Dimensions {
	return layout.Inset{Top: unit.Dp(10), Bottom: unit.Dp(10), Left: unit.Dp(14), Right: unit.Dp(14)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		if u.newS.Clicked(gtx) {
			u.start(false)
		}
		if u.pick.Clicked(gtx) {
			u.start(true)
		}
		return layout.Flex{Axis: layout.Horizontal, Alignment: layout.Middle}.Layout(gtx,
			layout.Flexed(1, func(gtx layout.Context) layout.Dimensions {
				l := material.Body2(u.th, u.h.cfg.Name+"  ·  "+u.h.cfg.Dir)
				l.Color = colDim
				return l.Layout(gtx)
			}),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				return material.Button(u.th, &u.newS, msg("uiNew")).Layout(gtx)
			}),
			layout.Rigid(layout.Spacer{Width: unit.Dp(8)}.Layout),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				b := material.Button(u.th, &u.pick, msg("uiPick"))
				b.Background = colCard
				return b.Layout(gtx)
			}),
		)
	})
}

// Soldaki oturum listesi: klasör adları.
func (u *ui) drawSide(gtx layout.Context) layout.Dimensions {
	gtx.Constraints.Max.X = gtx.Dp(unit.Dp(240))
	gtx.Constraints.Min.X = gtx.Constraints.Max.X
	roots := u.roots()
	return layout.Inset{Left: unit.Dp(10), Right: unit.Dp(6)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		return u.bar.Layout(gtx, len(roots), func(gtx layout.Context, i int) layout.Dimensions {
			us := u.ses[roots[i]]
			if us.tab.Clicked(gtx) {
				u.sel = us.root
			}
			b := material.Button(u.th, &us.tab, filepath.Base(us.root))
			b.Background = colCard
			if us.root == u.sel {
				b.Background = colLine
			}
			b.Color = colText
			return layout.Inset{Bottom: unit.Dp(6)}.Layout(gtx, b.Layout)
		})
	})
}

func (u *ui) roots() []string {
	out := make([]string, 0, len(u.ses))
	for k := range u.ses {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func (u *ui) drawChat(gtx layout.Context) layout.Dimensions {
	us := u.ses[u.sel]
	if us == nil {
		return layout.Center.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
			l := material.Body1(u.th, msg("uiEmpty"))
			l.Color = colDim
			return l.Layout(gtx)
		})
	}
	s := u.session(us.root)
	if us.send.Clicked(gtx) {
		u.post(us)
	}
	if us.stop.Clicked(gtx) && s != nil {
		s.interrupt()
	}
	return layout.Inset{Left: unit.Dp(6), Right: unit.Dp(14), Bottom: unit.Dp(12)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		return layout.Flex{Axis: layout.Vertical}.Layout(gtx,
			layout.Flexed(1, func(gtx layout.Context) layout.Dimensions {
				us.list.ScrollToEnd = true
				return us.list.Layout(gtx, len(us.blocks), func(gtx layout.Context, i int) layout.Dimensions {
					return u.drawBlock(gtx, us, us.blocks[i])
				})
			}),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				st := ""
				if s != nil {
					st = s.nowState()
				}
				l := material.Caption(u.th, map[string]string{"think": msg("uiThink"), "run": msg("uiRun"), "ask": msg("uiAsk")}[st])
				l.Color = colDim
				return layout.Inset{Top: unit.Dp(4), Bottom: unit.Dp(4)}.Layout(gtx, l.Layout)
			}),
			layout.Rigid(func(gtx layout.Context) layout.Dimensions {
				return layout.Flex{Axis: layout.Horizontal, Alignment: layout.End}.Layout(gtx,
					layout.Flexed(1, func(gtx layout.Context) layout.Dimensions {
						e := material.Editor(u.th, &us.ed, msg("uiHint"))
						e.Color = colText
						e.HintColor = colDim
						return widget.Border{Color: colLine, Width: unit.Dp(1), CornerRadius: unit.Dp(6)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
							return layout.UniformInset(unit.Dp(8)).Layout(gtx, e.Layout)
						})
					}),
					layout.Rigid(layout.Spacer{Width: unit.Dp(8)}.Layout),
					layout.Rigid(func(gtx layout.Context) layout.Dimensions {
						return material.Button(u.th, &us.send, msg("uiSend")).Layout(gtx)
					}),
					layout.Rigid(layout.Spacer{Width: unit.Dp(8)}.Layout),
					layout.Rigid(func(gtx layout.Context) layout.Dimensions {
						b := material.Button(u.th, &us.stop, msg("uiStop"))
						b.Background = colCard
						return b.Layout(gtx)
					}),
				)
			}),
		)
	})
}

func (u *ui) drawBlock(gtx layout.Context, us *uiSession, b *uiBlock) layout.Dimensions {
	return layout.Inset{Top: unit.Dp(6), Bottom: unit.Dp(6)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		switch b.kind {
		case "user":
			l := material.Body1(u.th, "› "+b.text)
			l.Color = colYou
			return l.Layout(gtx)
		case "tool":
			l := material.Caption(u.th, "· "+b.text)
			l.Color = colDim
			return l.Layout(gtx)
		case "note":
			l := material.Caption(u.th, b.text)
			l.Color = colDim
			return l.Layout(gtx)
		case "ask", "quiz":
			return u.drawAsk(gtx, us, b)
		default:
			return material.Body1(u.th, b.text).Layout(gtx)
		}
	})
}

func (u *ui) drawAsk(gtx layout.Context, us *uiSession, b *uiBlock) layout.Dimensions {
	for i := range b.btn {
		if b.btn[i].Clicked(gtx) && b.done == "" {
			u.answer(us, b, i)
		}
	}
	return widget.Border{Color: colLine, Width: unit.Dp(1), CornerRadius: unit.Dp(6)}.Layout(gtx, func(gtx layout.Context) layout.Dimensions {
		return layout.UniformInset(unit.Dp(10)).Layout(gtx, func(gtx layout.Context) layout.Dimensions {
			return layout.Flex{Axis: layout.Vertical}.Layout(gtx,
				layout.Rigid(func(gtx layout.Context) layout.Dimensions {
					l := material.Body1(u.th, b.text)
					if b.risk != "" {
						l.Color = colWarn
					}
					return l.Layout(gtx)
				}),
				layout.Rigid(layout.Spacer{Height: unit.Dp(8)}.Layout),
				layout.Rigid(func(gtx layout.Context) layout.Dimensions {
					if b.done != "" {
						l := material.Caption(u.th, "→ "+b.done)
						l.Color = colDim
						return l.Layout(gtx)
					}
					kids := make([]layout.FlexChild, 0, len(b.btn)*2)
					for i := range b.btn {
						i := i
						kids = append(kids, layout.Rigid(func(gtx layout.Context) layout.Dimensions {
							bt := material.Button(u.th, &b.btn[i], b.label[i])
							if b.can[i] == "no" {
								bt.Background = colCard
							}
							return bt.Layout(gtx)
						}), layout.Rigid(layout.Spacer{Width: unit.Dp(8)}.Layout))
					}
					return layout.Flex{Axis: layout.Horizontal}.Layout(gtx, kids...)
				}),
			)
		})
	})
}
