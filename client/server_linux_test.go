//go:build linux

package main

import (
	"strings"
	"testing"
)

func TestUnitText(t *testing.T) {
	root := unitText("/root/.local/bin/hurzeka", true, "/", "/root", true, nil)
	for _, w := range []string{`ExecStart="/root/.local/bin/hurzeka" server --auto --dir "/"`, "WantedBy=multi-user.target", `Environment="HOME=/root"`, "Restart=always"} {
		if !strings.Contains(root, w) {
			t.Errorf("kök: %q yok:\n%s", w, root)
		}
	}
	user := unitText("/home/a b/hurzeka", false, "", "/home/a b", false, map[string]string{"HURZEKA_URL": "http://x/%y"})
	for _, w := range []string{`ExecStart="/home/a b/hurzeka" server` + "\n", "WantedBy=default.target", `Environment="HURZEKA_URL=http://x/%%y"`} {
		if !strings.Contains(user, w) {
			t.Errorf("kullanıcı: %q yok:\n%s", w, user)
		}
	}
	if strings.Contains(user, "--auto") || strings.Contains(user, "--dir") {
		t.Error("istenmeyen seçenek")
	}
}
