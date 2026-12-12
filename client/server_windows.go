//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Windows'ta sunucu kipi Görev Zamanlayıcı ile oturum açılışında başlatılır.
const taskName = "Hurzeka Code Sunucu"

func serviceInstall(auto bool, dir string) {
	exe, err := os.Executable()
	if err != nil {
		fail(err)
	}
	if c := loadConfig(); c.Token == "" {
		if _, err := login(); err != nil {
			fail(err)
		}
	}
	// Yanında konsolsuz uygulama varsa görev onu çalıştırır: açılışta siyah pencere görünmez.
	if app := filepath.Join(filepath.Dir(exe), "Hurzeka-Code.exe"); !strings.EqualFold(filepath.Base(exe), "Hurzeka-Code.exe") {
		if _, err := os.Stat(app); err == nil {
			exe = app
		}
	}
	run := `"` + exe + `" server`
	if auto {
		run += " --auto"
	}
	if dir != "" {
		if abs, err := filepath.Abs(dir); err == nil {
			dir = abs
		}
		run += ` --dir "` + strings.TrimRight(dir, `\`) + `"`
	}
	// Yönetici olarak kurulursa görev bilgisayar açılırken, kimse oturum açmadan, sistem hesabıyla başlar (gerçek hizmet gibi);
	// ayarı ve varsayılan klasörü kurulumu yapan kullanıcıdan alır. Yönetici değilse kullanıcının oturum açılışında başlar.
	admin := exec.Command("net", "session").Run() == nil
	create := []string{"/Create", "/TN", taskName, "/SC", "ONLOGON", "/RL", "LIMITED", "/F"}
	if admin {
		run += ` --config "` + filepath.Dir(configPath()) + `"`
		if dir == "" {
			if home, err := os.UserHomeDir(); err == nil {
				run += ` --dir "` + strings.TrimRight(home, `\\`) + `"`
			}
		}
		create = []string{"/Create", "/TN", taskName, "/SC", "ONSTART", "/RU", "SYSTEM", "/RL", "HIGHEST", "/F"}
	}
	if out, err := exec.Command("schtasks", append(create, "/TR", run)...).CombinedOutput(); err != nil {
		fail(fmt.Errorf("schtasks: %s", strings.TrimSpace(string(out))))
	}
	_ = exec.Command("schtasks", "/Run", "/TN", taskName).Run()
	if admin {
		fmt.Println(green(fmt.Sprintf(msg("serverInstalled"), taskName)))
		fmt.Println(yellow(msg("serverSystem")))
	} else {
		fmt.Println(green(fmt.Sprintf(msg("serverLogon"), taskName)))
	}
	if auto {
		fmt.Println(yellow(msg("serverAutoWarn")))
	}
}

func serviceRemove() {
	_ = exec.Command("schtasks", "/End", "/TN", taskName).Run()
	_ = exec.Command("schtasks", "/Delete", "/TN", taskName, "/F").Run()
	fmt.Println(msg("serverRemoved"))
}

func serviceStatus() {
	c := exec.Command("schtasks", "/Query", "/TN", taskName, "/V", "/FO", "LIST")
	c.Stdout, c.Stderr = os.Stdout, os.Stderr
	_ = c.Run()
}
