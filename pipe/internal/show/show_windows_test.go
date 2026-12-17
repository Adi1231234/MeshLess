package show

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"testing"

	"golang.org/x/sys/windows"
)

// cmdExe is a command made the way sshd makes one.
func cmdExe(t *testing.T, command string) *exec.Cmd {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(filepath.Join(system, "cmd.exe"))
	cmd.SysProcAttr = &syscall.SysProcAttr{CmdLine: `cmd.exe /c ` + command}
	return cmd
}

// TestWrapKeepsTheLine checks that show-command gets the program, its line and the title back
// unchanged, the line standing for a title not given.
func TestWrapKeepsTheLine(t *testing.T) {
	cmd := cmdExe(t, `echo "a b" ^& "c\" d`)
	app := cmd.Path
	if err := Wrap(cmd, ""); err != nil {
		t.Fatal(err)
	}
	exe, _ := os.Executable()
	argv, err := windows.DecomposeCommandLine(cmd.SysProcAttr.CmdLine)
	if err != nil {
		t.Fatal(err)
	}
	line := `cmd.exe /c echo "a b" ^& "c\" d`
	want := []string{exe, "show-command", app, line, line}
	if cmd.Path != exe || strings.Join(argv, "|") != strings.Join(want, "|") {
		t.Fatalf("path %q, argv %q", cmd.Path, argv)
	}
}

// TestRunCopied runs a command the way show-here does, with a buffer as its window.
func TestRunCopied(t *testing.T) {
	cmd := cmdExe(t, `echo seen& echo oops 1>&2& exit 3`)
	var out, errs, window bytes.Buffer
	code := runCopied(cmd.Path, cmd.SysProcAttr.CmdLine, strings.NewReader(""), &out, &errs, &window)
	if code != 3 || !strings.Contains(out.String(), "seen") || !strings.Contains(errs.String(), "oops") {
		t.Fatalf("code %d, out %q, errs %q", code, out.String(), errs.String())
	}
	if !strings.Contains(window.String(), "seen") || !strings.Contains(window.String(), "oops") {
		t.Fatalf("window got %q", window.String())
	}
	if code := runCopied(`C:\nowhere\none.exe`, "none", nil, &out, &errs, nil); code != 127 {
		t.Fatalf("a missing program gave %d", code)
	}
}
