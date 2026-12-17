package show

import (
	"fmt"
	"os"
	"unsafe"

	"golang.org/x/sys/windows"
)

// desktop is the one the signed-in person sees.
const desktop = `winsta0\default`

// onScreen starts show-here on the person's desktop in a new console window titled with title,
// handing it this process's standard streams, waits for it and returns its exit code.
func onScreen(app, line, title string) int {
	code, err := startOnScreen(app, line, title)
	if err != nil {
		fmt.Fprintf(os.Stderr, "MeshLess: cannot show the command on the screen: %v\n", err)
		return 127
	}
	return code
}

func startOnScreen(app, line, title string) (int, error) {
	exe, err := os.Executable()
	if err != nil {
		return 0, err
	}
	si := &windows.StartupInfo{
		Desktop:    windows.StringToUTF16Ptr(desktop),
		Title:      windows.StringToUTF16Ptr(windowTitle(title)),
		Flags:      windows.STARTF_USESTDHANDLES | windows.STARTF_USESHOWWINDOW,
		ShowWindow: windows.SW_SHOWNORMAL,
	}
	si.Cb = uint32(unsafe.Sizeof(*si))
	si.StdInput, si.StdOutput, si.StdErr = inherited(os.Stdin), inherited(os.Stdout), inherited(os.Stderr)
	argv := windows.StringToUTF16Ptr(windows.ComposeCommandLine([]string{exe, "show-here", app, line}))
	var pi windows.ProcessInformation
	err = windows.CreateProcess(nil, argv, nil, nil, true, windows.CREATE_NEW_CONSOLE, nil, nil, si, &pi)
	if err != nil {
		return 0, err
	}
	defer windows.CloseHandle(pi.Process)
	windows.CloseHandle(pi.Thread)
	if _, err := windows.WaitForSingleObject(pi.Process, windows.INFINITE); err != nil {
		return 0, err
	}
	var code uint32
	err = windows.GetExitCodeProcess(pi.Process, &code)
	return int(code), err
}

// inherited marks f's handle to be passed on to the process started next.
func inherited(f *os.File) windows.Handle {
	h := windows.Handle(f.Fd())
	_ = windows.SetHandleInformation(h, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT)
	return h
}
