//go:build windows

package main

import (
	"context"
	"io"
	"os"
	"os/exec"
	"strconv"
	"syscall"
	"unicode/utf16"
	"unsafe"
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
	c.Cancel = func() error {
		return exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(c.Process.Pid)).Run()
	}
	return c
}
