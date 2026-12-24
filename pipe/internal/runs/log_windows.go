package runs

import (
	"os"

	"golang.org/x/sys/windows"
)

// addOnly is what a handle that a program writes its output to needs, without the right to change
// what is in the file already.
const addOnly = windows.FILE_GENERIC_WRITE&^windows.FILE_WRITE_DATA | windows.FILE_READ_ATTRIBUTES

// newLog makes the file a command writes its output to. Unlike os.OpenFile it lets the file be
// deleted while the command still has it, so a run that goes on does not hold up an uninstall.
func newLog(path string) (*os.File, error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	const share = windows.FILE_SHARE_READ | windows.FILE_SHARE_WRITE | windows.FILE_SHARE_DELETE
	h, err := windows.CreateFile(name, addOnly, share, nil, windows.CREATE_NEW, windows.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		return nil, &os.PathError{Op: "create", Path: path, Err: err}
	}
	return os.NewFile(uintptr(h), path), nil
}
