package main

import "testing"

func TestRiskCode(t *testing.T) {
	root := "/home/bir/proje"
	for _, c := range []struct {
		cmd, want string
	}{
		{"$ go test ./...", ""},
		{"$ git status", ""},
		{"$ ls -la src", ""},
		{"$ grep -rn foo .", ""},
		{"$ rm -rf build", "delete"},
		{"$ git clean -fd", "delete"},
		{"$ git push --force origin main", "force"},
		{"$ git reset --hard HEAD~1", "force"},
		{"$ sudo systemctl restart nginx", "system"},
		{"$ cat /etc/passwd", "outside"},
		{"$ cat /etc/hosts", "outside"},
		{"$ cat ../gizli.txt", "outside"},
		{"$ cat /tmp/not.txt", ""},
		{"$ echo bitti > /dev/null", ""},
		{"$ cat " + root + "/README.md", ""},
	} {
		if got := riskCode(root, "run", c.cmd); got != c.want {
			t.Errorf("%q: %q istendi, %q geldi", c.cmd, c.want, got)
		}
	}
	if got := riskCode(root, "files", "$ rm -rf /"); got != "" {
		t.Errorf("dosya onayı riskli sayılmamalı, %q geldi", got)
	}
}
