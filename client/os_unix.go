//go:build !windows

package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strings"
	"syscall"
)

func enableColors() {
	st, err := os.Stdout.Stat()
	colors = err == nil && st.Mode()&os.ModeCharDevice != 0 && os.Getenv("NO_COLOR") == "" && os.Getenv("TERM") != "dumb"
}

func consoleLine() (string, error, bool) { return "", nil, false }

func openBrowser(url string) {
	if runtime.GOOS == "darwin" {
		_ = exec.Command("open", url).Start()
	} else if os.Getenv("DISPLAY") != "" || os.Getenv("WAYLAND_DISPLAY") != "" {
		_ = exec.Command("xdg-open", url).Start()
	}
}

func shellName() string {
	if _, err := exec.LookPath("bash"); err == nil {
		return "bash"
	}
	return "sh"
}

// Komut kendi süreç grubunda çalışır; durdurulunca alt süreçleriyle birlikte kapanır.
func shellCommand(ctx context.Context, command string) *exec.Cmd {
	c := exec.CommandContext(ctx, shellName(), "-c", command)
	c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	c.Cancel = func() error { return syscall.Kill(-c.Process.Pid, syscall.SIGKILL) }
	return c
}

func hide(*exec.Cmd) {}

// Pencere açılamayan durumlar: adres yazılır, istenirse tarayıcıda açılır ve program durdurulana (Ctrl+C) kadar beklenir.
func plainWindow(url string, browser bool) {
	fmt.Println(url)
	if browser {
		openBrowser(url)
	}
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	<-sig
}

// Masaüstündeki hazır pencere araçlarıyla klasör seçtirir; hiçbiri yoksa boş döner.
// start doluysa pencere çalışma klasöründe açılır.
func toolPick(title, start string) string {
	if start == "" {
		start = "."
	}
	for _, c := range [][]string{{"zenity", "--file-selection", "--directory", "--title=" + title, "--filename=" + strings.TrimRight(start, "/") + "/"}, {"kdialog", "--getexistingdirectory", start, "--title", title}} {
		if out, err := exec.Command(c[0], c[1:]...).Output(); err == nil {
			return strings.TrimSpace(string(out))
		}
	}
	return ""
}

// Kapanmayan alt süreci sonlandırır.
func killTree(c *exec.Cmd) {
	if c.Process != nil {
		_ = c.Process.Kill()
	}
}
