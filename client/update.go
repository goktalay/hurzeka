package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Sürüm güncelleme: uygulama yayımlanan sürümü (indir/surum.txt) arada bir yoklar, yenisi çıkınca haber verir.
// Güncelleme sitedeki ya da bildirim alanındaki "Güncelle" ile başlar: yeni program indirilir, yayımlanan
// SHA-256 özetiyle doğrulanır, çalışan dosyanın yerine konur ve uygulama yeniden açılır.

var (
	latestMu sync.Mutex
	latestV  string // yayımlanan sürüm, bu sürümden yeniyse dolu
	updating sync.Mutex
)

func newer(a, b string) bool { // a, b'den yeni mi (1.2.10 > 1.2.9)
	x, y := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(x) || i < len(y); i++ {
		var m, n int
		if i < len(x) {
			m, _ = strconv.Atoi(x[i])
		}
		if i < len(y) {
			n, _ = strconv.Atoi(y[i])
		}
		if m != n {
			return m > n
		}
	}
	return false
}

func fetch(path string, limit int64) ([]byte, error) {
	c := &http.Client{Timeout: 10 * time.Minute}
	req, _ := http.NewRequest("GET", serverURL()+path, nil)
	req.Header.Set("User-Agent", "hurzeka-code/"+version)
	r, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", r.StatusCode)
	}
	return io.ReadAll(io.LimitReader(r.Body, limit))
}

func updateAvailable() string {
	latestMu.Lock()
	defer latestMu.Unlock()
	return latestV
}

// Uygulama açıkken sürümü yoklar; yeni sürümü ilk gördüğünde bir kez bildirir.
func watchUpdates() {
	told := ""
	for {
		if b, err := fetch("/indir/surum.txt", 64); err == nil {
			v := strings.TrimSpace(string(b))
			if v != "" && newer(v, version) {
				latestMu.Lock()
				latestV = v
				latestMu.Unlock()
				if told != v {
					told = v
					hint(fmt.Sprintf(msg("updateNew"), v))
				}
			}
		}
		time.Sleep(3 * time.Hour)
	}
}

// Bu programın yayımlanan dosya adı.
func buildName() string {
	if runtime.GOOS == "windows" {
		if gui != "" {
			return "hurzeka-code-windows-" + runtime.GOARCH + ".exe"
		}
		return "hurzeka-windows-" + runtime.GOARCH + ".exe"
	}
	return "hurzeka-" + runtime.GOOS + "-" + runtime.GOARCH
}

func download(name string, sums string) ([]byte, error) {
	want := ""
	for _, l := range strings.Split(sums, "\n") {
		f := strings.Fields(l)
		if len(f) == 2 && f[1] == name {
			want = f[0]
		}
	}
	if len(want) != 64 {
		return nil, errors.New(msg("updateBad"))
	}
	b, err := fetch("/indir/"+name+"?v="+want, 200<<20)
	if err != nil {
		return nil, err
	}
	if sum := sha256.Sum256(b); hex.EncodeToString(sum[:]) != want {
		return nil, errors.New(msg("updateBad"))
	}
	return b, nil
}

// Çalışan program dosyası silinemez ama yeniden adlandırılabilir: eskisi kenara alınır, yenisi yerine yazılır.
func replaceFile(p string, b []byte) error {
	old := p + ".eski"
	_ = os.Remove(old)
	if err := os.WriteFile(p+".yeni", b, 0o755); err != nil {
		return err
	}
	if err := os.Rename(p, old); err != nil {
		_ = os.Remove(p + ".yeni")
		return err
	}
	if err := os.Rename(p+".yeni", p); err != nil {
		_ = os.Rename(old, p)
		return err
	}
	if runtime.GOOS != "windows" {
		_ = os.Remove(old)
	}
	return nil
}

// Yeni sürümü kurar ve uygulamayı yeniden açar. stop: açık oturumları kapatır.
func selfUpdate(stop func()) {
	if !updating.TryLock() {
		return
	}
	defer updating.Unlock()
	err := func() error {
		exe, err := os.Executable()
		if err != nil {
			return err
		}
		if r, err := filepath.EvalSymlinks(exe); err == nil {
			exe = r
		}
		sums, err := fetch("/indir/SHA256SUMS", 1<<16)
		if err != nil {
			return err
		}
		b, err := download(buildName(), string(sums))
		if err != nil {
			return err
		}
		if err := replaceFile(exe, b); err != nil {
			return err
		}
		// Windows'ta aynı klasördeki terminal programı da yenilenir (kurulum ikisini birlikte koyar).
		if side := filepath.Join(filepath.Dir(exe), "hurzeka.exe"); runtime.GOOS == "windows" && gui != "" {
			if _, err := os.Stat(side); err == nil {
				if t, err := download("hurzeka-windows-"+runtime.GOARCH+".exe", string(sums)); err == nil {
					_ = replaceFile(side, t)
				}
			}
		}
		stop()
		args := []string{}
		if gui == "" {
			args = append(args, "app")
		}
		args = append(args, "--updated")
		if theHost != nil && theHost.headless {
			// Sunucu kipi: hizmet olarak çalışıyorsa systemd yeni dosyayla yeniden başlatır; elle başlatıldıysa aynı seçeneklerle yeniden açılır.
			if os.Getenv("INVOCATION_ID") != "" {
				fmt.Println("güncellendi, hizmet yeniden başlıyor")
				os.Exit(0)
			}
			args = os.Args[1:]
		}
		c := exec.Command(exe, args...)
		c.Env = os.Environ()
		if theHost != nil && theHost.headless {
			c.Stdout, c.Stderr = os.Stdout, os.Stderr
		}
		if err := c.Start(); err != nil {
			return err
		}
		fmt.Println("güncellendi, yeniden açılıyor")
		os.Exit(0)
		return nil
	}()
	if err != nil {
		notify(fmt.Sprintf(msg("updateFail"), err))
	}
}
