package leave

import (
	"strings"
	"testing"
)

// The test binary has no uninstall.ps1 beside it, so nothing is started here.
func TestStartNeedsTheUninstallerBesideTheProgram(t *testing.T) {
	err := Start()
	if err == nil || !strings.Contains(err.Error(), "no uninstaller") {
		t.Fatalf("got %v", err)
	}
}
