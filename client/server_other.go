//go:build !linux && !windows

package main

import "fmt"

// Hizmet kurulumu yalnızca Linux (systemd) ve Windows (Görev Zamanlayıcı) içindir; "hurzeka server" elle çalıştırılabilir.
func serviceInstall(bool, string) { fmt.Println(msg("serverLinuxOnly")) }
func serviceRemove()              { fmt.Println(msg("serverLinuxOnly")) }
func serviceStatus()              { fmt.Println(msg("serverLinuxOnly")) }
