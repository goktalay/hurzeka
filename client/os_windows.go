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
	"syscall"
	"time"
	"unicode/utf16"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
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
if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($d.SelectedPath)) }
$f.Close()`

func pickFolder(title string) string {
	c := exec.Command("powershell", "-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-Command", pickScript)
	c.Env = append(os.Environ(), "HURZEKA_TITLE="+title)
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
func openWindow(url string) {
	v, err := webviewloader.GetInstalledVersion()
	fmt.Fprintf(os.Stderr, "WebView2: %q %v\n", v, err)
	if err == nil && v != "" && nativeWindow(url) {
		return
	}
	browserWindow(url)
}

func nativeWindow(url string) bool {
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
	setIcon(uintptr(w.Window()))
	w.Navigate(url)
	fmt.Fprintln(os.Stderr, "pencere açıldı")
	w.Run()
	fmt.Fprintln(os.Stderr, "pencere kapandı")
	return true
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
