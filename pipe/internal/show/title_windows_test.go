package show

import (
	"strings"
	"testing"
)

// TestWindowTitle checks that a title is the command on one line, cut short when long.
func TestWindowTitle(t *testing.T) {
	if got := windowTitle("Get-Date;\r\n\tStart-Sleep  5"); got != "MeshLess: Get-Date; Start-Sleep 5" {
		t.Fatalf("got %q", got)
	}
	long := windowTitle(strings.Repeat("א", 300))
	if n := len([]rune(long)); n != len("MeshLess: ")+titleRunes || !strings.HasSuffix(long, "...") {
		t.Fatalf("got %d runes: %q", n, long)
	}
}
