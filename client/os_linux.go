//go:build linux

package main

import (
	_ "embed"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/ebitengine/purego"
)

//go:embed hurzeka.svg
var iconFile []byte

// Pencere, sistemde kurulu GTK 3 ve WebKitGTK kitaplıklarıyla çizilir. Kitaplıklar çalışırken yüklenir:
// program tek dosya kalır, kitaplık yoksa Chrome penceresine ya da tarayıcıya düşülür.
var (
	gtkInitCheck         func(argc, argv uintptr) int32
	gtkWindowNew         func(kind int32) uintptr
	gtkWindowSetTitle    func(w uintptr, title string)
	gtkWindowSetSize     func(w uintptr, width, height int32)
	gtkWindowSetPosition func(w uintptr, pos int32)
	gtkWindowSetIcon     func(w uintptr, file string, err uintptr) int32
	gtkWindowSetParent   func(w, parent uintptr)
	gtkWindowSetModal    func(w uintptr, on int32)
	gtkWindowPresent     func(w uintptr)
	gtkWindowIconify     func(w uintptr)
	gtkContainerAdd      func(c, w uintptr)
	gtkContainerBorder   func(c uintptr, width uint32)
	gtkWidgetShowAll     func(w uintptr)
	gtkWidgetDestroy     func(w uintptr)
	gtkMain              func()
	gtkMainQuit          func()
	gtkDialogNew         func() uintptr
	gtkDialogAddButton   func(d uintptr, text string, id int32) uintptr
	gtkDialogContent     func(d uintptr) uintptr
	gtkDialogRun         func(d uintptr) int32
	gtkLabelNew          func(text string) uintptr
	gtkLabelSetWrap      func(l uintptr, on int32)
	gtkLabelSetWidth     func(l uintptr, chars int32)
	gtkChooserNew        func(title string, parent uintptr, action int32, accept, cancel uintptr) uintptr
	gtkNativeRun         func(d uintptr) int32
	gtkChooserFilename   func(d uintptr) uintptr
	gObjectUnref         func(o uintptr)
	gFree                func(p uintptr)
	gIdleAdd             func(fn, data uintptr) uint32
	gSignalConnect       func(inst uintptr, name string, cb, data, destroy uintptr, flags int32) uint64
	gSetPrgname          func(name string)

	wkViewNew        func() uintptr
	wkLoadURI        func(v uintptr, uri string)
	wkLoadHTML       func(v uintptr, html string, base uintptr)
	wkGetSettings    func(v uintptr) uintptr
	wkClipboard      func(s uintptr, on int32)
	wkContextDefault func() uintptr
	wkCookieManager  func(ctx uintptr) uintptr
	wkCookieStorage  func(m uintptr, file string, kind int32)
	wkNavAction      func(decision uintptr) uintptr
	wkActionRequest  func(action uintptr) uintptr
	wkActionGesture  func(action uintptr) int32
	wkRequestURI     func(req uintptr) uintptr
	wkIgnore         func(decision uintptr)
	wkDownload       func(decision uintptr)
	wkMimeSupported  func(decision uintptr) int32
	wkAllow          func(request uintptr)

	libcSetenv func(name, value string, overwrite int32) int32
)

var (
	gtkUp    atomic.Bool // pencere açık ve ileti döngüsü çalışıyor
	mainWin  uintptr
	mainView uintptr
	jobsMu   sync.Mutex
	jobs     []func()
	idleCB   uintptr
)

func open(names ...string) (uintptr, error) {
	var last error
	for _, n := range names {
		h, err := purego.Dlopen(n, purego.RTLD_NOW|purego.RTLD_GLOBAL)
		if err == nil {
			return h, nil
		}
		last = err
	}
	return 0, last
}

// Kitaplıkları yükler; biri ya da bir işlevi eksikse hata döner.
func loadGtk() (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%v", r)
		}
	}()
	libc, err := open("libc.so.6")
	if err != nil {
		return err
	}
	purego.RegisterLibFunc(&libcSetenv, libc, "setenv")
	glib, err := open("libglib-2.0.so.0")
	if err != nil {
		return err
	}
	gobj, err := open("libgobject-2.0.so.0")
	if err != nil {
		return err
	}
	gtk, err := open("libgtk-3.so.0")
	if err != nil {
		return err
	}
	// Ekran kartı sürücüsüne bağlı boş pencere sorununa karşı: NVIDIA'da WebKit'in DMABUF çizimi kapatılır.
	if _, e := os.Stat("/proc/driver/nvidia"); e == nil {
		libcSetenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1", 0)
	}
	wk, err := open("libwebkit2gtk-4.1.so.0", "libwebkit2gtk-4.0.so.37")
	if err != nil {
		return err
	}
	for _, f := range []struct {
		fn   any
		lib  uintptr
		name string
	}{
		{&gFree, glib, "g_free"}, {&gIdleAdd, glib, "g_idle_add"}, {&gSetPrgname, glib, "g_set_prgname"},
		{&gObjectUnref, gobj, "g_object_unref"}, {&gSignalConnect, gobj, "g_signal_connect_data"},
		{&gtkInitCheck, gtk, "gtk_init_check"}, {&gtkWindowNew, gtk, "gtk_window_new"}, {&gtkWindowSetTitle, gtk, "gtk_window_set_title"},
		{&gtkWindowSetSize, gtk, "gtk_window_set_default_size"}, {&gtkWindowSetPosition, gtk, "gtk_window_set_position"},
		{&gtkWindowSetIcon, gtk, "gtk_window_set_icon_from_file"}, {&gtkWindowSetParent, gtk, "gtk_window_set_transient_for"},
		{&gtkWindowSetModal, gtk, "gtk_window_set_modal"}, {&gtkWindowPresent, gtk, "gtk_window_present"},
		{&gtkContainerAdd, gtk, "gtk_container_add"}, {&gtkContainerBorder, gtk, "gtk_container_set_border_width"},
		{&gtkWidgetShowAll, gtk, "gtk_widget_show_all"}, {&gtkWidgetDestroy, gtk, "gtk_widget_destroy"},
		{&gtkMain, gtk, "gtk_main"}, {&gtkMainQuit, gtk, "gtk_main_quit"},
		{&gtkDialogNew, gtk, "gtk_dialog_new"}, {&gtkDialogAddButton, gtk, "gtk_dialog_add_button"},
		{&gtkDialogContent, gtk, "gtk_dialog_get_content_area"}, {&gtkDialogRun, gtk, "gtk_dialog_run"},
		{&gtkLabelNew, gtk, "gtk_label_new"}, {&gtkLabelSetWrap, gtk, "gtk_label_set_line_wrap"}, {&gtkLabelSetWidth, gtk, "gtk_label_set_max_width_chars"},
		{&gtkChooserNew, gtk, "gtk_file_chooser_native_new"}, {&gtkNativeRun, gtk, "gtk_native_dialog_run"}, {&gtkChooserFilename, gtk, "gtk_file_chooser_get_filename"},
		{&wkViewNew, wk, "webkit_web_view_new"}, {&wkLoadURI, wk, "webkit_web_view_load_uri"}, {&wkLoadHTML, wk, "webkit_web_view_load_html"}, {&gtkWindowIconify, gtk, "gtk_window_iconify"}, {&wkGetSettings, wk, "webkit_web_view_get_settings"},
		{&wkClipboard, wk, "webkit_settings_set_javascript_can_access_clipboard"},
		{&wkContextDefault, wk, "webkit_web_context_get_default"}, {&wkCookieManager, wk, "webkit_web_context_get_cookie_manager"},
		{&wkCookieStorage, wk, "webkit_cookie_manager_set_persistent_storage"},
		{&wkNavAction, wk, "webkit_navigation_policy_decision_get_navigation_action"}, {&wkActionRequest, wk, "webkit_navigation_action_get_request"},
		{&wkActionGesture, wk, "webkit_navigation_action_is_user_gesture"}, {&wkRequestURI, wk, "webkit_uri_request_get_uri"},
		{&wkIgnore, wk, "webkit_policy_decision_ignore"}, {&wkDownload, wk, "webkit_policy_decision_download"},
		{&wkMimeSupported, wk, "webkit_response_policy_decision_is_mime_type_supported"}, {&wkAllow, wk, "webkit_permission_request_allow"},
	} {
		purego.RegisterLibFunc(f.fn, f.lib, f.name)
	}
	return nil
}

func cString(p uintptr) string {
	if p == 0 {
		return ""
	}
	q := *(*unsafe.Pointer)(unsafe.Pointer(&p)) // C'nin verdiği gösterge
	n := 0
	for *(*byte)(unsafe.Add(q, n)) != 0 {
		n++
	}
	return string(unsafe.Slice((*byte)(q), n))
}

// İşi pencerenin iş parçacığında çalıştırır ve bitmesini bekler: GTK yalnızca o iş parçacığından kullanılabilir.
func onMain(f func()) {
	done := make(chan struct{})
	jobsMu.Lock()
	jobs = append(jobs, func() { defer close(done); f() })
	jobsMu.Unlock()
	gIdleAdd(idleCB, 0)
	<-done
}

func ours(uri string) bool {
	s := serverURL()
	return uri == s || strings.HasPrefix(uri, s+"/") || !(strings.HasPrefix(uri, "http://") || strings.HasPrefix(uri, "https://"))
}

// Siteyi uygulamanın kendi penceresinde açar ve pencere kapanana kadar bekler.
func openWindow(next func() string) {
	if os.Getenv("HURZEKA_NO_WINDOW") != "" {
		plainWindow(next(), false)
		return
	}
	display := os.Getenv("DISPLAY") != "" || os.Getenv("WAYLAND_DISPLAY") != ""
	if display && nativeWindow(next) {
		return
	}
	url := next()
	if display && browserWindow(url) {
		return
	}
	openBrowser(url)
	if gui != "" && toolDialog(msg("appFallback")) {
		return
	}
	plainWindow(url, false)
}

func nativeWindow(next func() string) bool {
	runtime.LockOSThread() // pencere ve ileti döngüsü aynı iş parçacığında kalır
	if err := loadGtk(); err != nil {
		fmt.Fprintln(os.Stderr, "WebKitGTK yüklenemedi:", err)
		return false
	}
	gSetPrgname("hurzeka-code") // masaüstü kısayoluyla eşleşen uygulama kimliği; veri klasörünün adı da budur
	if gtkInitCheck(0, 0) == 0 {
		fmt.Fprintln(os.Stderr, "GTK başlatılamadı (ekran yok)")
		return false
	}
	dir := filepath.Dir(configPath())
	_ = os.MkdirAll(dir, 0o700)
	// Oturum çerezleri kalıcı olsun: uygulama her açılışta yeniden giriş istemesin.
	wkCookieStorage(wkCookieManager(wkContextDefault()), filepath.Join(dir, "pencere-cerezler.sqlite"), 1)

	win := gtkWindowNew(0)
	gtkWindowSetTitle(win, "Hürzeka Code")
	gtkWindowSetSize(win, 1280, 860)
	gtkWindowSetPosition(win, 1)
	if icon := filepath.Join(dir, "hurzeka.svg"); os.WriteFile(icon, iconFile, 0o600) == nil {
		gtkWindowSetIcon(win, icon, 0)
	}
	view := wkViewNew()
	wkClipboard(wkGetSettings(view), 1) // sitedeki "Kopyala" düğmeleri çalışsın
	gtkContainerAdd(win, view)
	mainWin, mainView = win, view

	idleCB = purego.NewCallback(func(uintptr) uintptr {
		jobsMu.Lock()
		var f func()
		if len(jobs) > 0 {
			f, jobs = jobs[0], jobs[1:]
		}
		jobsMu.Unlock()
		if f != nil {
			f()
		}
		return 0
	})
	gSignalConnect(win, "destroy", purego.NewCallback(func(uintptr, uintptr) uintptr {
		mainWin = 0
		gtkMainQuit()
		return 0
	}), 0, 0, 0)
	// Site dışına giden bağlantılar varsayılan tarayıcıda açılır; pencerede gösterilemeyen dosyalar indirilir.
	gSignalConnect(view, "decide-policy", purego.NewCallback(func(_, decision, kind, _ uintptr) uintptr {
		switch kind {
		case 0, 1: // gezinme, yeni pencere
			action := wkNavAction(decision)
			uri := cString(wkRequestURI(wkActionRequest(action)))
			if kind == 1 && ours(uri) {
				wkLoadURI(mainView, uri)
				wkIgnore(decision)
				return 1
			}
			if !ours(uri) && (kind == 1 || wkActionGesture(action) != 0) {
				_ = exec.Command("xdg-open", uri).Start()
				wkIgnore(decision)
				return 1
			}
		case 2: // yanıt
			if wkMimeSupported(decision) == 0 {
				wkDownload(decision)
				return 1
			}
		}
		return 0
	}), 0, 0, 0)
	// Mikrofon gibi izinler: pencerede yalnızca Hürzeka sitesi açıldığı için kabul edilir.
	gSignalConnect(view, "permission-request", purego.NewCallback(func(_, request, _ uintptr) uintptr {
		wkAllow(request)
		return 1
	}), 0, 0, 0)

	// Açılış ekranı hemen görünür; adres hazır olunca (en az splashMin sonra) siteye geçilir.
	wkLoadHTML(view, splashHTML(), 0)
	gtkWidgetShowAll(win)
	if startHidden {
		gtkWindowIconify(win) // bilgisayarla birlikte başladı: simge durumunda bekler
	}
	began := time.Now()
	go func() {
		url := next()
		if d := splashMin - time.Since(began); d > 0 {
			time.Sleep(d)
		}
		for !gtkUp.Load() {
			time.Sleep(20 * time.Millisecond)
		}
		onMain(func() {
			if mainView != 0 {
				wkLoadURI(mainView, url)
			}
		})
	}()
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-sig
		onMain(gtkMainQuit)
	}()
	gtkUp.Store(true)
	fmt.Fprintln(os.Stderr, "pencere açıldı")
	gtkMain()
	gtkUp.Store(false)
	signal.Stop(sig)
	fmt.Fprintln(os.Stderr, "pencere kapandı")
	return true
}

// Yedek yol: Chrome, Edge, Brave ya da Chromium adres çubuğu olmadan kendi profil klasörüyle açılır.
func browserWindow(url string) bool {
	profile := filepath.Join(filepath.Dir(configPath()), "pencere")
	for _, name := range []string{"google-chrome", "google-chrome-stable", "microsoft-edge", "brave-browser", "chromium", "chromium-browser"} {
		exe, err := exec.LookPath(name)
		if err != nil {
			continue
		}
		c := exec.Command(exe, "--app="+url, "--user-data-dir="+profile, "--class=hurzeka-code", "--no-first-run", "--no-default-browser-check", "--window-size=1280,860")
		began := time.Now()
		err = c.Run()
		fmt.Fprintf(os.Stderr, "tarayıcı süreci bitti (%s): %v, %s\n", name, err, time.Since(began).Round(time.Second))
		if time.Since(began) > 3*time.Second { // pencere açılıp kapatıldı
			return true
		}
	}
	return false
}

// Klasör seçme penceresi. HURZEKA_PICK verilirse o klasör seçilmiş sayılır (deneme için).
func pickFolder(title, start string) string {
	if v := os.Getenv("HURZEKA_PICK"); v != "" {
		return v
	}
	if !gtkUp.Load() {
		return toolPick(title, start)
	}
	out := ""
	onMain(func() {
		d := gtkChooserNew(title, mainWin, 2, 0, 0) // klasör seçimi
		if gtkNativeRun(d) == -3 {                  // kabul edildi
			p := gtkChooserFilename(d)
			out = cString(p)
			gFree(p)
		}
		gObjectUnref(d)
	})
	return out
}

// Kullanıcıya ileti gösterir ve kapatılmasını bekler. Pencere açıksa onun üstünde, değilse masaüstü araçlarıyla.
func notify(text string) {
	fmt.Fprintln(os.Stderr, text)
	if gtkUp.Load() {
		onMain(func() {
			d := gtkDialogNew()
			gtkWindowSetTitle(d, "Hürzeka Code")
			if mainWin != 0 {
				gtkWindowSetParent(d, mainWin)
			}
			gtkWindowSetModal(d, 1)
			l := gtkLabelNew(text)
			gtkLabelSetWrap(l, 1)
			gtkLabelSetWidth(l, 60)
			box := gtkDialogContent(d)
			gtkContainerBorder(box, 16)
			gtkContainerAdd(box, l)
			gtkDialogAddButton(d, msg("ok"), -5)
			gtkWidgetShowAll(d)
			gtkDialogRun(d)
			gtkWidgetDestroy(d)
		})
		return
	}
	if gui != "" {
		toolDialog(text)
	}
}

// Araya girmeyen bildirim: masaüstünün bildirim balonu.
func hint(text string) {
	fmt.Fprintln(os.Stderr, text)
	_ = exec.Command("notify-send", "-a", "Hürzeka Code", "Hürzeka Code", text).Start()
}

// Başka bir açılış denemesinde (kısayola yeniden tıklandı) pencere öne gelir.
func showWindow() {
	if gtkUp.Load() {
		onMain(func() {
			if mainWin != 0 {
				gtkWindowPresent(mainWin)
			}
		})
	}
}

// Oturum açılışında başlatma: masaüstü ortamlarının ortak "autostart" klasörüne kısayol yazılır.
func autostartFile() string {
	dir, err := os.UserConfigDir()
	if err != nil {
		return ""
	}
	return filepath.Join(dir, "autostart", "hurzeka-code.desktop")
}

func autostartGet() (bool, bool) {
	p := autostartFile()
	if p == "" || gui == "" {
		return false, false
	}
	_, err := os.Stat(p)
	return err == nil, true
}

func autostartSet(on bool) error {
	p := autostartFile()
	if p == "" {
		return os.ErrNotExist
	}
	if !on {
		if err := os.Remove(p); err != nil && !os.IsNotExist(err) {
			return err
		}
		return nil
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	text := "[Desktop Entry]\nType=Application\nName=Hürzeka Code\nExec=env HURZEKA_GUI=1 \"" + exe + "\" app --tray\nIcon=hurzeka-code\nX-GNOME-Autostart-enabled=true\n"
	return os.WriteFile(p, []byte(text), 0o644)
}

// Evet/hayır sorusu: pencere açıksa onun üstünde, değilse zenity ya da kdialog ile. Sorulamazsa hayır sayılır.
func askYesNo(text string) bool {
	if gtkUp.Load() {
		yes := false
		onMain(func() {
			d := gtkDialogNew()
			gtkWindowSetTitle(d, "Hürzeka Code")
			if mainWin != 0 {
				gtkWindowSetParent(d, mainWin)
			}
			gtkWindowSetModal(d, 1)
			l := gtkLabelNew(text)
			gtkLabelSetWrap(l, 1)
			gtkLabelSetWidth(l, 60)
			box := gtkDialogContent(d)
			gtkContainerBorder(box, 16)
			gtkContainerAdd(box, l)
			gtkDialogAddButton(d, msg("no"), -9)
			gtkDialogAddButton(d, msg("yes"), -8)
			gtkWidgetShowAll(d)
			yes = gtkDialogRun(d) == -8
			gtkWidgetDestroy(d)
		})
		return yes
	}
	for _, c := range [][]string{{"zenity", "--question", "--no-wrap", "--title=Hürzeka Code", "--text=" + text}, {"kdialog", "--title", "Hürzeka Code", "--yesno", text}} {
		if _, err := exec.LookPath(c[0]); err == nil {
			return exec.Command(c[0], c[1:]...).Run() == nil
		}
	}
	return false
}

// İndirilen dosya çalıştırılabilir bir kurulumsa (AppImage, .run, .sh) başlatılır; paket dosyaları (.deb, .rpm) yalnızca indirilmiş kalır.
func runInstaller(p string, args []string) (bool, error) {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".appimage", ".run", ".sh":
		return true, exec.Command(p, args...).Start()
	}
	return false, nil
}

// zenity ya da kdialog ile ileti penceresi; gösterilebildiyse true.
func toolDialog(text string) bool {
	for _, c := range [][]string{{"zenity", "--info", "--no-wrap", "--title=Hürzeka Code", "--text=" + text}, {"kdialog", "--title", "Hürzeka Code", "--msgbox", text}} {
		if _, err := exec.LookPath(c[0]); err == nil {
			_ = exec.Command(c[0], c[1:]...).Run()
			return true
		}
	}
	_ = exec.Command("notify-send", "Hürzeka Code", text).Run()
	return false
}

// Menüden açılan uygulamanın terminali yoktur: yazdıkları ve kitaplık iletileri bu dosyaya gider.
func logTo(p string) {
	f, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return
	}
	_ = syscall.Dup3(int(f.Fd()), 1, 0)
	_ = syscall.Dup3(int(f.Fd()), 2, 0)
}
