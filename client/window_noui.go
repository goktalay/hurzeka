//go:build !ui

package main

// Kendi penceresi olmayan derlemeler (terminal, sunucu kipi, eski pencere): arayüz yok.
const haveUI = false

func runUI(*host) {}
