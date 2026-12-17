package leave

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

// The log's folder is new each time and open to administrators only: no ordinary user may
// plant a file or a link in it.
func TestLogIsInANewFolderOnlyAdministratorsOpen(t *testing.T) {
	first, second := made(t), made(t)
	if filepath.Dir(first) == filepath.Dir(second) {
		t.Fatalf("both logs in %s", filepath.Dir(first))
	}
	sd, err := windows.GetNamedSecurityInfo(filepath.Dir(first), windows.SE_FILE_OBJECT,
		windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(err)
	}
	dacl := sd.String()
	if !strings.HasPrefix(dacl, "D:P") {
		t.Fatalf("the folder inherits access: %s", dacl)
	}
	for _, everyone := range []string{";;;BU)", ";;;AU)", ";;;WD)", ";;;IU)"} {
		if strings.Contains(dacl, everyone) {
			t.Fatalf("users may open the folder: %s", dacl)
		}
	}
}

// made creates a log and returns its path, removed with its folder when the test ends.
func made(t *testing.T) string {
	t.Helper()
	f, err := createLog()
	if err != nil {
		t.Fatal(err)
	}
	_ = f.Close()
	t.Cleanup(func() { _ = os.RemoveAll(filepath.Dir(f.Name())) })
	return f.Name()
}
