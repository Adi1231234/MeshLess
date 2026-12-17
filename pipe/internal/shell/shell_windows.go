package shell

import (
	"io"
	"os"
	"path/filepath"
	"syscall"

	"github.com/charmbracelet/x/conpty"
	"golang.org/x/sys/windows"
)

// Start runs PowerShell in a new 80 by 24 pseudo console. The console closes when PowerShell
// ends; closing the returned stream ends PowerShell.
func Start() (io.ReadWriteCloser, error) {
	c, err := conpty.New(80, 24, 0)
	if err != nil {
		return nil, err
	}
	system, err := windows.GetSystemDirectory()
	if err != nil {
		c.Close()
		return nil, err
	}
	exe := filepath.Join(system, `WindowsPowerShell\v1.0\powershell.exe`)
	attr := &syscall.ProcAttr{Dir: os.Getenv("SystemDrive") + `\`}
	pid, handle, err := c.Spawn(exe, []string{exe, "-NoLogo"}, attr)
	if err != nil {
		c.Close()
		return nil, err
	}
	p, err := os.FindProcess(pid) // takes its own handle: the pid cannot be reused before
	windows.CloseHandle(windows.Handle(handle))
	if err != nil {
		c.Close()
		return nil, err
	}
	go func() {
		_, _ = p.Wait()
		_ = c.Close() // the reader gets an error and the channel ends
	}()
	stop := func() error {
		_ = p.Kill()
		// Until the console is closed it may wait to write: read its output away meanwhile.
		go func() { _, _ = io.Copy(io.Discard, c) }()
		return nil
	}
	return term{pty: c, stop: stop}, nil
}
