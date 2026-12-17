package leave

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"

	"golang.org/x/sys/windows"
)

// Start runs uninstall.ps1, which the installer leaves beside this program, in a process of its
// own: it stops this service, so it must outlive it, and a running program cannot delete its own
// file. Its output goes to MeshLess-uninstall.log in the system's temporary folder, since the
// uninstall deletes MeshLess's own folders and the log in them.
func Start() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	script := filepath.Join(filepath.Dir(exe), "uninstall.ps1")
	if _, err := os.Stat(script); err != nil {
		return fmt.Errorf("no uninstaller beside the program (installed before it was kept there?): %w", err)
	}
	logFile, err := os.Create(filepath.Join(os.TempDir(), "MeshLess-uninstall.log"))
	if err != nil {
		return err
	}
	defer logFile.Close() // the child has its own handle once started
	system := os.Getenv("SystemRoot")
	powershell := filepath.Join(system, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	cmd := exec.Command(powershell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script)
	cmd.Dir = system // not inside a folder it is about to delete
	cmd.Stdout, cmd.Stderr = logFile, logFile
	// A console without a window: Windows PowerShell started with no console at all
	// (DETACHED_PROCESS) exits at once, doing nothing.
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NO_WINDOW | windows.CREATE_NEW_PROCESS_GROUP}
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
