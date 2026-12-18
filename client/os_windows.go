//go:build windows

package main

import (
	"context"
	_ "embed"
	"encoding/base64"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows/registry"
)

var (
	kernel32         = syscall.NewLazyDLL("kernel32.dll")
	setConsoleMode   = kernel32.NewProc("SetConsoleMode")
	setConsoleOutCP  = kernel32.NewProc("SetConsoleOutputCP")
	readConsoleWProc = kernel32.NewProc("ReadConsoleW")
)

// Renkleri ve UTF-8 çıktıyı açar; eski konsollarda açılamazsa renksiz devam eder.
func enableColors() {
	h := syscall.Handle(os.Stdout.Fd())
	var mode uint32
	if syscall.GetConsoleMode(h, &mode) != nil {
		return
	}
	setConsoleOutCP.Call(65001)
	r, _, _ := setConsoleMode.Call(uintptr(h), uintptr(mode|0x0004))
	colors = r != 0 && os.Getenv("NO_COLOR") == ""
}

// Konsoldan Unicode satır okur: Türkçe harfler kod sayfasından bağımsız doğru gelir.
func consoleLine() (string, error, bool) {
	h := syscall.Handle(os.Stdin.Fd())
	var mode uint32
	if syscall.GetConsoleMode(h, &mode) != nil {
		return "", nil, false
	}
	buf := make([]uint16, 16384)
	var n uint32
	r, _, e := readConsoleWProc.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), uintptr(unsafe.Pointer(&n)), 0)
	if r == 0 {
		return "", e, true
	}
	if n == 0 {
		return "", io.EOF, true
	}
	return string(utf16.Decode(buf[:n])), nil, true
}

func openBrowser(url string) {
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}

func shellName() string { return "powershell" }

func shellCommand(ctx context.Context, command string) *exec.Cmd {
	c := exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; "+command)
	hide(c)
	c.Cancel = func() error {
		k := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(c.Process.Pid))
		hide(k)
		return k.Run()
	}
	return c
}

// Kapanmayan alt süreci, başlattıklarıyla birlikte sonlandırır (npx gibi sarmalayıcılar asıl süreci altta çalıştırır).
func killTree(c *exec.Cmd) {
	if c.Process == nil {
		return
	}
	k := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(c.Process.Pid))
	hide(k)
	_ = k.Run()
}

// Pencereli uygulamada komutlar konsol penceresi açmadan çalışır.
func hide(c *exec.Cmd) {
	if gui != "" {
		c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	}
}

var (
	user32       = syscall.NewLazyDLL("user32.dll")
	messageBox   = user32.NewProc("MessageBoxW")
	setStdHandle = kernel32.NewProc("SetStdHandle")
)

// Klasör seçme penceresi: Windows'un kendi penceresi PowerShell üzerinden açılır, her zaman en önde durur.
// Seçilen yol Türkçe harfler bozulmasın diye base64 olarak okunur. Vazgeçilirse boş döner.
const pickScript = `Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.Form
$f.TopMost = $true; $f.ShowInTaskbar = $false; $f.Opacity = 0; $f.StartPosition = 'CenterScreen'
$f.Show(); $f.Activate()
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = $env:HURZEKA_TITLE; $d.ShowNewFolderButton = $true
if ($env:HURZEKA_DIR) { $d.SelectedPath = $env:HURZEKA_DIR }
if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($d.SelectedPath)) }
$f.Close()`

// start boşsa pencere sistemin seçtiği yerde, doluysa çalışma klasöründe açılır.
func pickFolder(title, start string) string {
	c := exec.Command("powershell", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-Command", pickScript)
	c.Env = append(os.Environ(), "HURZEKA_TITLE="+title, "HURZEKA_DIR="+start)
	hide(c)
	out, err := c.Output()
	fmt.Fprintf(os.Stderr, "klasör seçimi: %q %v\n", strings.TrimSpace(string(out)), err)
	if err != nil {
		return ""
	}
	b, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(out)))
	if err != nil {
		return ""
	}
	return string(b)
}

// Pencereli uygulamanın konsolu yoktur: yazdıkları ve beklenmeyen hatalar bu dosyaya gider.
func logTo(p string) {
	f, err := os.OpenFile(p, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return
	}
	os.Stdout, os.Stderr = f, f
	log.SetOutput(f) // pencere kitaplığının hata iletileri de buraya düşsün
	setStdHandle.Call(uintptr(uint32(0xfffffff4)), f.Fd())
	setStdHandle.Call(uintptr(uint32(0xfffffff5)), f.Fd())
}

func notify(text string) {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString("Hürzeka Code")
	messageBox.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), 0x40|0x40000)
}

//go:embed hurzeka.ico
var iconFile []byte

var (
	setDpiContext = user32.NewProc("SetProcessDpiAwarenessContext")
	getDpiSystem  = user32.NewProc("GetDpiForSystem")
	loadImage     = user32.NewProc("LoadImageW")
	sendMessage   = user32.NewProc("SendMessageW")
	getMetrics    = user32.NewProc("GetSystemMetrics")
)

// Siteyi uygulamanın kendi penceresinde açar ve pencere kapanana kadar bekler.
// Pencere Windows'un yerleşik WebView2 bileşeniyle çizilir; bileşen yoksa Edge ya da Chrome penceresine düşülür.
func openWindow(next func() string) {
	v, err := webviewloader.GetInstalledVersion()
	fmt.Fprintf(os.Stderr, "WebView2: %q %v\n", v, err)
	if err == nil && v != "" && nativeWindow(next) {
		return
	}
	browserWindow(next())
}

func nativeWindow(next func() string) bool {
	runtime.LockOSThread() // pencere ve ileti döngüsü aynı iş parçacığında kalır
	scale := uint(96)
	if setDpiContext.Find() == nil && getDpiSystem.Find() == nil {
		setDpiContext.Call(^uintptr(3)) // ekran ölçeğine göre net çizim (PER_MONITOR_AWARE_V2)
		if d, _, _ := getDpiSystem.Call(); d >= 96 && d <= 480 {
			scale = uint(d)
		}
	}
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:         true, // sağ tık menüsü (kopyala, yapıştır) açık kalsın
		AutoFocus:     true,
		DataPath:      filepath.Join(filepath.Dir(configPath()), "pencere-wv"),
		WindowOptions: webview2.WindowOptions{Title: "Hürzeka Code", Width: 1280 * scale / 96, Height: 860 * scale / 96, Center: true},
	})
	if w == nil {
		fmt.Fprintln(os.Stderr, "WebView2 penceresi açılamadı")
		return false
	}
	hwnd := uintptr(w.Window())
	setIcon(hwnd)
	themeTitle(hwnd)
	restorePlace(hwnd)
	mainHwnd = hwnd
	trayStart(hwnd)
	if startHidden && trayOn {
		showWin.Call(hwnd, 0) // SW_HIDE: bilgisayarla birlikte başladı, bildirim alanında bekler
	}
	// Açılış ekranı hemen görünür; adres hazır olunca (en az splashMin sonra) siteye geçilir.
	w.SetHtml(splashHTML())
	began := time.Now()
	go func() {
		url := next()
		if d := splashMin - time.Since(began); d > 0 {
			time.Sleep(d)
		}
		w.Dispatch(func() { w.Navigate(url) })
	}()
	fmt.Fprintln(os.Stderr, "pencere açıldı")
	w.Run()
	trayStop()
	fmt.Fprintln(os.Stderr, "pencere kapandı")
	return true
}

// --- Bildirim alanı simgesi ---------------------------------------------------
// Pencere kapatılınca uygulama kapanmaz, bildirim alanına gizlenir: açık oturumlar ve siteden uzaktan kontrol
// çalışmaya devam eder. Simgeye tıklamak pencereyi geri getirir; sağ tık menüsünden çıkılır ve
// "Windows ile birlikte başlat" seçilir. Simge eklenemezse pencere eskisi gibi kapanır.

var (
	shell32         = syscall.NewLazyDLL("shell32.dll")
	shellNotifyIcon = shell32.NewProc("Shell_NotifyIconW")
	setWindowLong   = user32.NewProc("SetWindowLongPtrW")
	callWindowProc  = user32.NewProc("CallWindowProcW")
	showWin         = user32.NewProc("ShowWindow")
	setForeground   = user32.NewProc("SetForegroundWindow")
	isIconic        = user32.NewProc("IsIconic")
	createPopupMenu = user32.NewProc("CreatePopupMenu")
	appendMenu      = user32.NewProc("AppendMenuW")
	trackPopupMenu  = user32.NewProc("TrackPopupMenu")
	destroyMenu     = user32.NewProc("DestroyMenu")
	getCursorPos    = user32.NewProc("GetCursorPos")
	destroyWindow   = user32.NewProc("DestroyWindow")
	postMessage     = user32.NewProc("PostMessageW")

	mainHwnd  uintptr
	oldProc   uintptr
	trayOn    bool
	trayData  notifyIconData
	trayTold  bool
	trayProcC = syscall.NewCallback(trayProc)
)

const (
	wmClose   = 0x0010
	wmTray    = 0x8000 + 77 // WM_APP + 77: simgeden gelen ileti
	wmShow    = 0x8000 + 78 // başka bir açılış denemesi: pencereyi öne getir
	nifAll    = 0x1 | 0x2 | 0x4
	nifInfo   = 0x10
	cmdOpen   = 1
	cmdAuto   = 2
	cmdQuit   = 3
	cmdUpdate = 4
	wmHint    = 0x8000 + 79 // bildirim balonu göster
	gwlpProc  = ^uintptr(3) // GWLP_WNDPROC = -4
	runKey    = `Software\Microsoft\Windows\CurrentVersion\Run`
	runValue  = "HurzekaCode"
)

type notifyIconData struct {
	cbSize           uint32
	hWnd             uintptr
	uID              uint32
	uFlags           uint32
	uCallbackMessage uint32
	hIcon            uintptr
	szTip            [128]uint16
	dwState          uint32
	dwStateMask      uint32
	szInfo           [256]uint16
	uVersion         uint32
	szInfoTitle      [64]uint16
	dwInfoFlags      uint32
	guidItem         [16]byte
	hBalloonIcon     uintptr
}

func trayStart(hwnd uintptr) {
	defer func() { // simge yalnızca kolaylıktır: burada çıkan hata uygulamayı durdurmaz
		if r := recover(); r != nil {
			fmt.Fprintln(os.Stderr, "bildirim alanı simgesi eklenemedi:", r)
		}
	}()
	p := filepath.Join(filepath.Dir(configPath()), "hurzeka.ico")
	name, _ := syscall.UTF16PtrFromString(p)
	size, _, _ := getMetrics.Call(49) // SM_CXSMICON
	icon, _, _ := loadImage.Call(0, uintptr(unsafe.Pointer(name)), 1, size, size, 0x10)
	if icon == 0 {
		return
	}
	trayData = notifyIconData{hWnd: hwnd, uID: 1, uFlags: nifAll, uCallbackMessage: wmTray, hIcon: icon}
	trayData.cbSize = uint32(unsafe.Sizeof(trayData))
	copy(trayData.szTip[:], syscall.StringToUTF16("Hürzeka Code"))
	if r, _, _ := shellNotifyIcon.Call(0, uintptr(unsafe.Pointer(&trayData))); r == 0 { // NIM_ADD
		return
	}
	old, _, _ := setWindowLong.Call(hwnd, gwlpProc, trayProcC)
	if old == 0 {
		shellNotifyIcon.Call(2, uintptr(unsafe.Pointer(&trayData)))
		return
	}
	oldProc, trayOn = old, true
}

func trayStop() {
	if trayOn {
		trayOn = false
		shellNotifyIcon.Call(2, uintptr(unsafe.Pointer(&trayData))) // NIM_DELETE
	}
}

// Pencerenin ileti işleyicisinin önüne geçer; ilgilenmediği her iletiyi özgün işleyiciye aktarır.
func trayProc(hwnd, m, wp, lp uintptr) uintptr {
	if m == wmClose || m == 0x0232 { // kapanırken ve taşıma ya da boyutlandırma bitince pencerenin yeri saklanır
		savePlace(hwnd)
	}
	switch {
	case m == wmClose && trayOn:
		showWin.Call(hwnd, 0) // SW_HIDE
		if !trayTold {        // ilk gizlenişte bir kez haber verilir
			trayTold = true
			d := trayData
			d.uFlags = nifInfo
			copy(d.szInfo[:255], syscall.StringToUTF16(msg("trayHidden")))
			copy(d.szInfoTitle[:], syscall.StringToUTF16("Hürzeka Code"))
			d.dwInfoFlags = 1
			shellNotifyIcon.Call(1, uintptr(unsafe.Pointer(&d))) // NIM_MODIFY
		}
		return 0
	case m == wmHint:
		hintMu.Lock()
		text := hintText
		hintMu.Unlock()
		d := trayData
		d.uFlags = nifInfo
		copy(d.szInfo[:255], syscall.StringToUTF16(text))
		copy(d.szInfoTitle[:], syscall.StringToUTF16("Hürzeka Code"))
		d.dwInfoFlags = 1
		shellNotifyIcon.Call(1, uintptr(unsafe.Pointer(&d)))
		return 0
	case m == wmShow:
		raise(hwnd)
		return 0
	case m == wmTray:
		switch lp & 0xffff {
		case 0x0202, 0x0203: // sol tık, çift tık
			raise(hwnd)
		case 0x0205: // sağ tık
			trayMenu(hwnd)
		}
		return 0
	}
	r, _, _ := callWindowProc.Call(oldProc, hwnd, m, wp, lp)
	return r
}

func raise(hwnd uintptr) {
	if r, _, _ := isIconic.Call(hwnd); r != 0 {
		showWin.Call(hwnd, 9) // SW_RESTORE
	} else {
		showWin.Call(hwnd, 5) // SW_SHOW
	}
	setForeground.Call(hwnd)
}

func trayMenu(hwnd uintptr) {
	menu, _, _ := createPopupMenu.Call()
	if menu == 0 {
		return
	}
	defer destroyMenu.Call(menu)
	add := func(id uintptr, flags uintptr, text string) {
		t, _ := syscall.UTF16PtrFromString(text)
		appendMenu.Call(menu, flags, id, uintptr(unsafe.Pointer(t)))
	}
	on, _ := autostartGet()
	check := uintptr(0)
	if on {
		check = 0x8 // MF_CHECKED
	}
	add(cmdOpen, 0, msg("trayOpen"))
	add(cmdAuto, check, msg("trayAuto"))
	if v := updateAvailable(); v != "" {
		add(cmdUpdate, 0, fmt.Sprintf(msg("trayUpdate"), v))
	}
	add(0, 0x800, "") // ayırıcı
	add(cmdQuit, 0, msg("trayQuit"))
	var pt struct{ x, y int32 }
	getCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	setForeground.Call(hwnd)                                                                        // menü, dışına tıklanınca kapansın
	cmd, _, _ := trackPopupMenu.Call(menu, 0x0100|0x0020, uintptr(pt.x), uintptr(pt.y), 0, hwnd, 0) // TPM_RETURNCMD | TPM_BOTTOMALIGN
	switch cmd {
	case cmdOpen:
		raise(hwnd)
	case cmdAuto:
		if err := autostartSet(!on); err != nil {
			fmt.Fprintln(os.Stderr, "otomatik başlatma:", err)
		}
	case cmdUpdate:
		go func() {
			defer crashed()
			selfUpdate(theHost.stopAll)
		}()
	case cmdQuit:
		trayStop()
		destroyWindow.Call(hwnd)
	}
}

var (
	hintMu   sync.Mutex
	hintText string
)

// Araya girmeyen bildirim: bildirim alanı simgesinden balon. Simge yoksa yalnızca kayda yazılır.
func hint(text string) {
	fmt.Fprintln(os.Stderr, text)
	if !trayOn || mainHwnd == 0 {
		return
	}
	if r := []rune(text); len(r) > 250 {
		text = string(r[:250])
	}
	hintMu.Lock()
	hintText = text
	hintMu.Unlock()
	postMessage.Call(mainHwnd, wmHint, 0, 0)
}

// Başka bir açılış denemesinde (kısayola yeniden tıklandı) pencere öne gelir.
func showWindow() {
	if raiseUI != nil { // programın kendi penceresi
		raiseUI()
		return
	}
	if mainHwnd != 0 {
		postMessage.Call(mainHwnd, wmShow, 0, 0)
	}
}

// Windows ile birlikte başlatma: oturum açılışında çalışan programlar listesine (yalnızca bu kullanıcı için) yazılır.
func autostartGet() (bool, bool) {
	if gui == "" {
		return false, false
	}
	k, err := registry.OpenKey(registry.CURRENT_USER, runKey, registry.QUERY_VALUE)
	if err != nil {
		return false, true
	}
	defer k.Close()
	v, _, err := k.GetStringValue(runValue)
	return err == nil && v != "", true
}

func autostartSet(on bool) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, runKey, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	if !on {
		if err := k.DeleteValue(runValue); err != nil && err != registry.ErrNotExist {
			return err
		}
		return nil
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	return k.SetStringValue(runValue, `"`+exe+`" --tray`)
}

func askYesNo(text string) bool {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString("Hürzeka Code")
	r, _, _ := messageBox.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), 0x4|0x20|0x40000) // Evet/Hayır, soru, en önde
	return r == 6
}

// İndirilen kurulum dosyasını başlatır: .msi Windows Installer ile, .exe doğrudan. Başka türde dosya yalnızca indirilmiş kalır.
func runInstaller(p string, args []string) (bool, error) {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".msi":
		return true, exec.Command("msiexec", append([]string{"/i", p}, args...)...).Start()
	case ".exe":
		return true, exec.Command(p, args...).Start()
	}
	return false, nil
}

// Pencerenin başlık ve görev çubuğu simgesi: programla gelen simge dosyası ayar klasörüne yazılıp oradan yüklenir.
func setIcon(hwnd uintptr) {
	p := filepath.Join(filepath.Dir(configPath()), "hurzeka.ico")
	if os.WriteFile(p, iconFile, 0o600) != nil {
		return
	}
	name, err := syscall.UTF16PtrFromString(p)
	if err != nil {
		return
	}
	for which, metric := range map[uintptr]uintptr{1: 11, 0: 49} { // büyük: SM_CXICON, küçük: SM_CXSMICON
		size, _, _ := getMetrics.Call(metric)
		if h, _, _ := loadImage.Call(0, uintptr(unsafe.Pointer(name)), 1, size, size, 0x10); h != 0 {
			sendMessage.Call(hwnd, 0x80, which, h)
		}
	}
}

// --- Başlık çubuğu ve pencerenin yeri -----------------------------------------

var (
	dwmSetAttr   = syscall.NewLazyDLL("dwmapi.dll").NewProc("DwmSetWindowAttribute")
	getPlacement = user32.NewProc("GetWindowPlacement")
	setPlacement = user32.NewProc("SetWindowPlacement")
)

// Başlık çubuğu sitenin kenar çubuğuyla aynı renkte çizilir; Windows koyu temadaysa koyu olur.
// Renk ayarı Windows 11'de geçerlidir; eski sürümlerde yalnızca açık/koyu seçimi uygulanır ya da hiçbir şey değişmez.
func themeTitle(hwnd uintptr) {
	if dwmSetAttr.Find() != nil {
		return
	}
	dark := uint32(0)
	if k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`, registry.QUERY_VALUE); err == nil {
		if v, _, err := k.GetIntegerValue("AppsUseLightTheme"); err == nil && v == 0 {
			dark = 1
		}
		k.Close()
	}
	back, text := uint32(0x00EDF4F5), uint32(0x00131414) // 0x00BBGGRR: #f5f4ed, #141413
	if dark == 1 {
		back, text = 0x001D1E1F, 0x00F5F9FA // #1f1e1d, #faf9f5
	}
	for attr, v := range map[uintptr]*uint32{20: &dark, 35: &back, 36: &text} { // koyu başlık, başlık rengi, başlık yazısı
		dwmSetAttr.Call(hwnd, attr, uintptr(unsafe.Pointer(v)), 4)
	}
}

// WINDOWPLACEMENT: pencerenin olağan konumu, boyutu ve büyütülmüş olup olmadığı.
type placement struct {
	length, flags, showCmd uint32
	min, max               [2]int32
	normal                 [4]int32
}

func placePath() string { return filepath.Join(filepath.Dir(configPath()), "pencere.yer") }

// Pencere kapatılıp açılınca bıraktığın yerde ve boyutta gelir.
func savePlace(hwnd uintptr) {
	var p placement
	p.length = uint32(unsafe.Sizeof(p))
	if r, _, _ := getPlacement.Call(hwnd, uintptr(unsafe.Pointer(&p))); r == 0 {
		return
	}
	_ = os.WriteFile(placePath(), []byte(fmt.Sprintf("%d %d %d %d %d", p.showCmd, p.normal[0], p.normal[1], p.normal[2], p.normal[3])), 0o600)
}

func restorePlace(hwnd uintptr) {
	b, err := os.ReadFile(placePath())
	if err != nil {
		return
	}
	var p placement
	if n, _ := fmt.Sscanf(string(b), "%d %d %d %d %d", &p.showCmd, &p.normal[0], &p.normal[1], &p.normal[2], &p.normal[3]); n != 5 {
		return
	}
	if p.normal[2]-p.normal[0] < 480 || p.normal[3]-p.normal[1] < 360 { // bozuk ya da kullanılamayacak kadar küçük kayıt
		return
	}
	if p.showCmd != 3 { // yalnızca "büyütülmüş" korunur; simge durumunda ya da gizli açılmaz
		p.showCmd = 1
	}
	p.length = uint32(unsafe.Sizeof(p))
	setPlacement.Call(hwnd, uintptr(unsafe.Pointer(&p))) // ekran dışında kalan konumu Windows görünür alana çeker
}

// Yedek yol: Edge ya da Chrome adres çubuğu olmadan kendi profil klasörüyle açılır; ikisi de yoksa varsayılan tarayıcı kullanılır.
// Tarayıcı süreci işi başka bir sürece devredip hemen çıkabilir; o durumda profil kilidi durdukça pencere açık sayılır.
func browserWindow(url string) {
	var places []string
	for _, root := range []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LOCALAPPDATA")} {
		if root != "" {
			places = append(places, filepath.Join(root, "Microsoft", "Edge", "Application", "msedge.exe"), filepath.Join(root, "Google", "Chrome", "Application", "chrome.exe"))
		}
	}
	for _, exe := range places {
		if _, err := os.Stat(exe); err != nil {
			continue
		}
		profile := filepath.Join(filepath.Dir(configPath()), "pencere")
		c := exec.Command(exe, "--app="+url, "--user-data-dir="+profile, "--no-first-run", "--no-default-browser-check", "--window-size=1280,860")
		began := time.Now()
		err := c.Run()
		fmt.Fprintf(os.Stderr, "tarayıcı süreci bitti: %v, %s\n", err, time.Since(began).Round(time.Second))
		if err != nil {
			continue
		}
		for locked(filepath.Join(profile, "lockfile")) { // pencere başka bir tarayıcı sürecinde yaşıyor
			time.Sleep(2 * time.Second)
		}
		return
	}
	openBrowser(url)
	notify(msg("appFallback"))
}

// Tarayıcı çalışırken profil klasöründeki kilit dosyasını açık tutar: dosya varsa ve silinemiyorsa pencere açıktır.
func locked(p string) bool {
	if _, err := os.Stat(p); err != nil {
		return false
	}
	return os.Remove(p) != nil
}
