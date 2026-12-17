package main

import (
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// Aynı çağrı aynı hatayı üst üste verince modele "dur" notu eklenmeli, başarılı sonuçta sayaç sıfırlanmalı.
func TestLoopGuard(t *testing.T) {
	s := &session{}
	c := call{ID: "1", Name: "mcp__solidcraft__call_command", Arguments: `{"id":"solid.box"}`}
	bad := "Error: write |1: The pipe is being closed."
	for i := 1; i <= 2; i++ {
		if got := s.loopGuard(c, bad); got != bad {
			t.Fatalf("%d. hatada not eklenmemeli: %q", i, got)
		}
	}
	got := s.loopGuard(c, bad)
	if !strings.HasPrefix(got, bad) || !strings.Contains(got, "Do not repeat it") {
		t.Fatalf("3. hatada uyarı eklenmeli: %q", got)
	}
	if out := s.loopGuard(c, "ok"); out != "ok" || s.failN != 0 {
		t.Fatalf("başarılı sonuç sayacı sıfırlamalı: %q %d", out, s.failN)
	}
	if out := s.loopGuard(c, bad); out != bad {
		t.Fatalf("sayaç sıfırlandıktan sonra ilk hata temiz gelmeli: %q", out)
	}
	other := call{ID: "2", Name: c.Name, Arguments: `{"id":"solid.cylinder"}`}
	if out := s.loopGuard(other, bad); out != bad {
		t.Fatalf("başka argümanla gelen hata ayrı sayılmalı: %q", out)
	}
}

// Süreç ölünce sunucu düşmüş sayılmalı ve yeniden başlatılabilmeli.
func TestMCPRevive(t *testing.T) {
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("sh yok")
	}
	m := &mcpServer{name: "deneme", conf: mcpConf{Command: sh, Args: []string{"-c", "cat"}}, waiting: map[int]chan rpcReply{}, dead: make(chan struct{}), root: os.TempDir()}
	if err := m.spawn(); err != nil {
		t.Fatalf("başlatılamadı: %v", err)
	}
	if m.down() {
		t.Fatal("yeni başlayan sunucu ayakta sayılmalı")
	}
	first := m.cmd.Process.Pid
	killTree(m.cmd)
	_ = m.cmd.Wait()
	for i := 0; i < 100 && !m.down(); i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if !m.down() {
		t.Fatal("süreç ölünce sunucu düşmüş sayılmalı")
	}
	if err := m.spawn(); err != nil { // revive tanışma da ister; burada yalnızca sürecin yenilendiğine bakılır
		t.Fatalf("yeniden başlatılamadı: %v", err)
	}
	if m.down() || m.cmd.Process.Pid == first {
		t.Fatalf("yeni süreç beklenir: down=%v pid=%d", m.down(), m.cmd.Process.Pid)
	}
	m.close()
}
