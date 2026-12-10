package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// SSH aracı: üyenin adresini verdiği bilgisayarda, bu bilgisayarda kurulu OpenSSH istemcisiyle tek bir komut çalıştırır.
// Kimlik doğrulama bu bilgisayardaki anahtarlarla (ssh-agent, ~/.ssh) yapılır; üye parola verdiyse o kullanılır.
// Parola ssh'a komut satırından değil, programın kendisi üzerinden (SSH_ASKPASS) iletilir ve hiçbir yere yazılmaz.

var sshHost = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._:%-]{0,252}$`)
var sshUser = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9._@\\-]{0,63}$`)

// ssh parola sorduğunda programı çağırır: parola ortamdan okunur ve yalnızca parola sorusuna verilir.
func askpass() bool {
	p, ok := os.LookupEnv("HURZEKA_ASKPASS")
	if !ok {
		return false
	}
	if q := strings.ToLower(strings.Join(os.Args[1:], " ")); !strings.Contains(q, "pass") {
		os.Exit(1) // ana makine anahtarı onayı gibi başka sorular yanıtlanmaz
	}
	fmt.Println(p)
	return true
}

func (s *session) ssh(ctx context.Context, a args) (string, error) {
	host, user, command := strings.TrimSpace(a.Host), strings.TrimSpace(a.User), strings.TrimSpace(a.Command)
	if at := strings.LastIndex(host, "@"); at > 0 && user == "" {
		user, host = host[:at], host[at+1:]
	}
	if !sshHost.MatchString(host) {
		return "", errors.New("host must be an IP address or host name")
	}
	if user != "" && !sshUser.MatchString(user) {
		return "", errors.New("user is not valid")
	}
	if a.Port < 0 || a.Port > 65535 {
		return "", errors.New("port is not valid")
	}
	if command == "" {
		return "", errors.New("command is required")
	}
	bin, err := exec.LookPath("ssh")
	if err != nil {
		return "", errors.New("the OpenSSH client (ssh) is not installed on this computer")
	}
	where := host
	if user != "" {
		where = user + "@" + host
	}
	if a.Port > 0 && a.Port != 22 {
		where += ":" + strconv.Itoa(a.Port)
	}
	fmt.Println("\n" + accent("● ssh "+where))
	show("  $ ", bold, command, 20)
	if ok, reason := s.approve("ssh:"+where, msg("askSSH"), true, "ssh "+where, "$ "+command); !ok {
		return declined(reason), nil
	}
	seconds := a.Timeout
	if seconds <= 0 {
		seconds = 120
	}
	ctx, cancel := context.WithTimeout(ctx, time.Duration(min(seconds, 600))*time.Second)
	defer cancel()
	// accept-new: ilk bağlantıda ana makine anahtarı kaydedilir; sonradan değişirse bağlantı reddedilir.
	opts := []string{"-T", "-o", "ConnectTimeout=10", "-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3", "-o", "LogLevel=ERROR"}
	if a.Password != "" {
		opts = append(opts, "-o", "NumberOfPasswordPrompts=1", "-o", "PreferredAuthentications=publickey,password,keyboard-interactive")
	} else {
		opts = append(opts, "-o", "BatchMode=yes")
	}
	if a.Port > 0 {
		opts = append(opts, "-p", strconv.Itoa(a.Port))
	}
	if user != "" {
		opts = append(opts, "-l", user)
	}
	cmd := exec.CommandContext(ctx, bin, append(opts, "--", host, command)...)
	hide(cmd)
	if a.Password != "" {
		self, _ := os.Executable()
		cmd.Env = append(os.Environ(), "SSH_ASKPASS="+self, "SSH_ASKPASS_REQUIRE=force", "HURZEKA_ASKPASS="+a.Password)
		if os.Getenv("DISPLAY") == "" {
			cmd.Env = append(cmd.Env, "DISPLAY=:0") // eski OpenSSH sürümleri parolayı yalnızca DISPLAY varken programdan ister
		}
	}
	out := &capped{}
	cmd.Stdout, cmd.Stderr = out, out
	cmd.WaitDelay = 3 * time.Second
	err = cmd.Run()
	text := strings.ToValidUTF8(strings.ReplaceAll(out.String(), "\x00", ""), "?")
	if a.Password != "" {
		text = strings.ReplaceAll(text, a.Password, "***")
	}
	status := "exit code 0"
	if errors.Is(ctx.Err(), context.DeadlineExceeded) {
		status = fmt.Sprintf("stopped: timed out after %d seconds", min(seconds, 600))
	} else if ctx.Err() != nil {
		status = "stopped by the user"
	} else if err != nil {
		var ee interface{ ExitCode() int }
		if errors.As(err, &ee) {
			status = fmt.Sprintf("exit code %d", ee.ExitCode())
			if ee.ExitCode() == 255 {
				status += " (ssh could not connect or sign in"
				if a.Password == "" {
					status += "; no key on this computer was accepted: ask the user for a password or to install a key"
				}
				status += ")"
			}
		} else {
			status = "could not start: " + err.Error()
		}
	}
	lines := strings.Split(strings.TrimRight(text, "\n"), "\n")
	for _, l := range lines[max(0, len(lines)-12):] {
		fmt.Println(dim("  " + clipText(l, 200)))
	}
	fmt.Println(dim("  [" + status + "]"))
	s.emit("result", "text", strings.Join(lines[max(0, len(lines)-30):], "\n")+"\n["+status+"]")
	if text == "" {
		text = "(no output)"
	}
	return text + "\n[" + status + "]", nil
}

func hasSSH() bool {
	_, err := exec.LookPath("ssh")
	return err == nil
}
