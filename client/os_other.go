//go:build !windows && !linux

package main

import (
	"fmt"
	"os"
)

func pickFolder(title, start string) string {
	if v := os.Getenv("HURZEKA_PICK"); v != "" {
		return v
	}
	return toolPick(title, start)
}

func notify(text string) { fmt.Fprintln(os.Stderr, text) }

func logTo(string) {}

func openWindow(next func() string) { plainWindow(next(), os.Getenv("HURZEKA_NO_WINDOW") == "") }

func showWindow() {}

func hint(text string) { fmt.Fprintln(os.Stderr, text) }

func autostartGet() (bool, bool) { return false, false }

func autostartSet(bool) error { return nil }

func askYesNo(string) bool { return false }

func runInstaller(string, []string) (bool, error) { return false, nil }
