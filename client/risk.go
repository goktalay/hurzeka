package main

import "strings"

// Riskli komut: onay kartında uyarı şeridi çıkar, "her zaman izin ver" kapanır ve
// "bu tür için hep izin" ile düzenleme modu bu komutu sormadan çalıştırmaz.
// Tam otomatik modda kullanıcı zaten her şeyi devrettiği için yalnızca uyarı yazılır.
// Kabaca bakar: kaçırdığı bir komut olabilir, ama yanlış yere uyarı koymaması önemli.
func riskCode(root, kind, detail string) string {
	if kind != "run" && !strings.HasPrefix(kind, "ssh") {
		return ""
	}
	cmd := " " + strings.ToLower(strings.Join(strings.Fields(strings.TrimPrefix(detail, "$ ")), " ")) + " "
	switch {
	case has(cmd, " sudo ", " doas ", " su -", " shutdown", " reboot ", " halt ", " mkfs", " fdisk ", " iptables ",
		" systemctl stop", " systemctl disable", " systemctl restart", " chmod -r ", " chown -r ", " dd if=", " dd of=",
		" /dev/sd", " /dev/nvme", " docker system prune", " kill -9 -1", " useradd ", " userdel ", " passwd "):
		return "system"
	case has(cmd, " rm -r", " rm -fr", " rm -f ", " rmdir ", " shred ", " truncate ", " -delete ", " drop table",
		" drop database", " delete from ", " docker volume rm", " docker rm ", " git clean ", " dropdb "):
		return "delete"
	case has(cmd, " --force", " --hard", " push -f ", " -f origin", " --no-verify", " --allow-empty-force",
		" git filter-branch", " npm publish", " kill -9 "):
		return "force"
	case outside(root, cmd):
		return "outside"
	}
	return ""
}

func has(cmd string, words ...string) bool {
	for _, w := range words {
		if strings.Contains(cmd, w) {
			return true
		}
	}
	return false
}

// Komut proje klasörünün dışına uzanıyor mu: ".." ile çıkan ya da kök altında olmayan mutlak yol.
func outside(root, cmd string) bool {
	low := strings.ToLower(root)
	for _, w := range strings.Fields(cmd) {
		w = strings.Trim(w, `"'`)
		if strings.HasPrefix(w, "~/") || w == "~" || strings.HasPrefix(w, "../") || strings.Contains(w, "/../") {
			return true
		}
		if strings.HasPrefix(w, "/") && !strings.HasPrefix(w, low+"/") && w != low {
			if has(" "+w+" ", " /tmp/", " /dev/null ", " /proc/", " /sys/") { // zararsız yollar
				continue
			}
			return true
		}
	}
	return false
}
