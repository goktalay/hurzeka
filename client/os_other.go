//go:build !windows && !linux

package main

import (
	"fmt"
	"os"
)

func pickFolder(title string) string {
	if v := os.Getenv("HURZEKA_PICK"); v != "" {
		return v
	}
	return toolPick(title)
}

func notify(text string) { fmt.Fprintln(os.Stderr, text) }

func logTo(string) {}

func openWindow(url string) { plainWindow(url, os.Getenv("HURZEKA_NO_WINDOW") == "") }
