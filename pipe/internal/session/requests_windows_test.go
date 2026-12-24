package session

import (
	"bytes"
	"log"
	"strings"
	"testing"
)

// The helper asks for Ctrl+Alt+Del on the stream that also carries what it has to say.
func TestOnlyTheHelpersRequestPressesCtrlAltDel(t *testing.T) {
	var logged bytes.Buffer
	defer log.SetOutput(log.Writer())
	log.SetOutput(&logged)
	pressed := 0
	followRequests(strings.NewReader("viewer: gone\nsas\r\nno sas here\nsas\n"), func() { pressed++ })
	if pressed != 2 {
		t.Errorf("pressed %d times, asked for 2", pressed)
	}
	for _, line := range []string{"screen: viewer: gone\n", "screen: no sas here\n"} {
		if !strings.Contains(logged.String(), line) {
			t.Errorf("%q is not in the log: %q", line, logged.String())
		}
	}
	if n := strings.Count(logged.String(), "\n"); n != 2 {
		t.Errorf("%d lines logged, want 2: %q", n, logged.String())
	}
}
