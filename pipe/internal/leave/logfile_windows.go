package leave

import (
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"golang.org/x/sys/windows"
)

// adminsOnly lets SYSTEM, administrators and the folder's owner in, and no one else; nothing is
// inherited from the folder above.
const adminsOnly = "D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;OW)"

// createLog makes the uninstaller's log, uninstall.log, in a new folder of the system's
// temporary folder named MeshLess-uninstall-<random>, which only administrators may open. Where
// that temporary folder is C:\Windows\Temp (Windows without GetTempPath2), every user may create
// files in it: a fixed name could be planted there first, as a link to a file SYSTEM would then
// overwrite. A folder made new, under a name no one knows ahead, with its own access list, cannot.
func createLog() (*os.File, error) {
	sd, err := windows.SecurityDescriptorFromString(adminsOnly)
	if err != nil {
		return nil, err
	}
	sa := &windows.SecurityAttributes{Length: uint32(unsafe.Sizeof(windows.SecurityAttributes{})),
		SecurityDescriptor: sd}
	for range 5 {
		dir := filepath.Join(os.TempDir(), "MeshLess-uninstall-"+rand.Text()[:12])
		name, err := windows.UTF16PtrFromString(dir)
		if err != nil {
			return nil, err
		}
		err = windows.CreateDirectory(name, sa)
		if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
			continue
		}
		if err != nil {
			return nil, err
		}
		return os.Create(filepath.Join(dir, "uninstall.log"))
	}
	return nil, errors.New("no new folder for the uninstall log")
}
