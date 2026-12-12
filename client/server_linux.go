//go:build linux

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func isRoot() bool { return os.Geteuid() == 0 }

// Kök kullanıcıda sistem hizmeti, diğerlerinde kullanıcı hizmeti yönetilir.
func systemctl(args ...string) *exec.Cmd {
	if !isRoot() {
		args = append([]string{"--user"}, args...)
	}
	return exec.Command("systemctl", args...)
}

func serviceStatus() {
	c := systemctl("status", "hurzeka", "--no-pager")
	c.Stdout, c.Stderr = os.Stdout, os.Stderr
	_ = c.Run()
}

func servicePath() string {
	if isRoot() {
		return "/etc/systemd/system/hurzeka.service"
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".config", "systemd", "user", "hurzeka.service")
}

func serviceInstall(auto bool, dir string) {
	if _, err := exec.LookPath("systemctl"); err != nil {
		fail(fmt.Errorf("%s", msg("serverNoSystemd")))
	}
	exe, err := os.Executable()
	if err != nil {
		fail(err)
	}
	if r, err := filepath.EvalSymlinks(exe); err == nil {
		exe = r
	}
	if c := loadConfig(); c.Token == "" { // bağlantı kurulumdan önce, soru sorulabilirken yapılır
		if _, err := login(); err != nil {
			fail(err)
		}
	}
	home, _ := os.UserHomeDir()
	env := map[string]string{}
	for _, k := range []string{"HURZEKA_URL", "XDG_CONFIG_HOME"} {
		if v := os.Getenv(k); v != "" {
			env[k] = v
		}
	}
	if dir != "" {
		if abs, err := filepath.Abs(dir); err == nil {
			dir = abs
		}
	}
	unit := unitText(exe, auto, dir, home, isRoot(), env)
	p := servicePath()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		fail(err)
	}
	if err := os.WriteFile(p, []byte(unit), 0o644); err != nil {
		fail(err)
	}
	for _, a := range [][]string{{"daemon-reload"}, {"enable", "hurzeka"}, {"restart", "hurzeka"}} {
		if out, err := systemctl(a...).CombinedOutput(); err != nil {
			fail(fmt.Errorf("systemctl %s: %s", strings.Join(a, " "), strings.TrimSpace(string(out))))
		}
	}
	if !isRoot() {
		// Oturum kapalıyken de çalışsın; yetki yoksa uyarılır, hizmet yine kurulmuştur.
		if err := exec.Command("loginctl", "enable-linger", os.Getenv("USER")).Run(); err != nil {
			fmt.Println(yellow(msg("serverLinger")))
		}
	}
	fmt.Println(green(fmt.Sprintf(msg("serverInstalled"), p)))
	if auto {
		fmt.Println(yellow(msg("serverAutoWarn")))
	}
}

func serviceRemove() {
	_ = systemctl("disable", "--now", "hurzeka").Run()
	_ = os.Remove(servicePath())
	_ = systemctl("daemon-reload").Run()
	fmt.Println(msg("serverRemoved"))
}

// systemd hizmet dosyasının metni. Kök kullanıcıda sistem hizmeti (multi-user.target), diğerlerinde kullanıcı hizmeti (default.target).
func unitText(exe string, auto bool, dir, home string, root bool, env map[string]string) string {
	quote := func(s string) string {
		return `"` + strings.NewReplacer(`\`, `\\`, `"`, `\"`, "%", "%%").Replace(s) + `"`
	}
	run := quote(exe) + " server"
	if auto {
		run += " --auto"
	}
	if dir != "" {
		run += " --dir " + quote(dir)
	}
	lines := "Environment=" + quote("HOME="+home) + "\n"
	for _, k := range []string{"HURZEKA_URL", "XDG_CONFIG_HOME"} {
		if v := env[k]; v != "" {
			lines += "Environment=" + quote(k+"="+v) + "\n"
		}
	}
	target := "default.target"
	if root {
		target = "multi-user.target"
	}
	return "[Unit]\nDescription=Hürzeka Code sunucusu\nAfter=network-online.target\nWants=network-online.target\n\n[Service]\nExecStart=" + run + "\n" + lines +
		"WorkingDirectory=" + home + "\nRestart=always\nRestartSec=5\n\n[Install]\nWantedBy=" + target + "\n"
}
