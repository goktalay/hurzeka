//go:build ui && windows

package main

import (
	"gioui.org/app"
	gevent "gioui.org/io/event"
)

// Pencere oluşunca Windows'a özgü süslemeler: uygulama simgesi ve koyu başlık çubuğu.
// Program ikinci kez çalıştırıldığında pencereyi öne getiren kanca da burada kurulur.
func (u *ui) view(e gevent.Event) {
	v, ok := e.(app.Win32ViewEvent)
	if !ok || !v.Valid() {
		return
	}
	hwnd := v.HWND
	setIcon(hwnd)
	themeTitle(hwnd)
	raiseUI = func() {
		if ic, _, _ := isIconic.Call(hwnd); ic != 0 {
			showWin.Call(hwnd, 9) // SW_RESTORE
		}
		setForeground.Call(hwnd)
	}
}
