package main

import "testing"

// Hızlı mod oturumla saklanır, siteye bildirilmek üzere işaretlenir; istek sürerken dosyaya yazılmaz.
func TestFastSaved(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("HOME", dir)
	root := t.TempDir()
	s := &session{root: root, resume: "abc"}
	s.setFast(true)
	if !s.dirty.Load() {
		t.Fatal("mod değişikliği bildirilmek üzere işaretlenmedi")
	}
	again := func() *session {
		x := &session{root: root}
		if !x.load("abc") {
			t.Fatal("oturum yüklenmedi")
		}
		return x
	}
	if !again().fast.Load() {
		t.Fatal("hızlı mod hatırlanmadı")
	}
	s.setState("think")
	s.setFast(false)
	if !again().fast.Load() {
		t.Fatal("istek sürerken dosyaya yazıldı")
	}
	s.setState("")
	s.save()
	if again().fast.Load() {
		t.Fatal("derin mod saklanmadı")
	}
}
