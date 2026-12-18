package main

import (
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
)

// Ekransız sunucu kipi: "hurzeka server". Pencere açmaz; siteden başlatılan oturumları bu bilgisayarda çalıştırır.
// "hurzeka server install" bunu systemd hizmeti olarak kurar; bilgisayar açılınca kendiliğinden başlar.
func serverCommand(args []string) {
	sub, auto, dir := "", false, ""
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "--auto", "--tam", "--otomatik":
			auto = true
		case "--dir", "--klasor":
			if i+1 < len(args) {
				i++
				dir = args[i]
			}
		default:
			sub = args[i]
		}
	}
	switch sub {
	case "install", "kur":
		serviceInstall(auto, dir)
	case "uninstall", "kaldir", "kaldır":
		serviceRemove()
	case "status", "durum":
		serviceStatus()
	case "":
		serverRun(auto, dir)
	default:
		fmt.Println(msg("serverHelp"))
	}
}

func serverRun(auto bool, dir string) {
	enableColors()
	c := loadConfig()
	if c.Token == "" {
		if st, err := os.Stdin.Stat(); err != nil || st.Mode()&os.ModeCharDevice == 0 {
			// Hizmet olarak çalışırken soru sorulamaz: çıkış kodu 0 ile durur, systemd yeniden denemez.
			fmt.Fprintln(os.Stderr, msg("serverNoLogin"))
			return
		}
		var err error
		if c, err = login(); err != nil {
			fail(err)
		}
	}
	home, _ := os.UserHomeDir()
	if dir != "" {
		home = dir
	}
	if abs, err := filepath.Abs(home); err == nil {
		home = abs
	}
	h := &host{cfg: c, live: map[string]*session{}, headless: true, auto: auto, home: home}
	if l, err := startLocal(h); err != nil {
		fmt.Fprintln(os.Stderr, "yerel sunucu açılamadı:", err)
	} else {
		defer l.close()
	}
	theHost = h
	mode := msg("serverAsk")
	if auto {
		mode = msg("serverAuto")
	}
	fmt.Printf("%s\n", fmt.Sprintf(msg("serverUp"), version, c.Name, home, mode))
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	go func() {
		<-stop
		h.stopAll()
		os.Exit(0)
	}()
	h.poll()
}
