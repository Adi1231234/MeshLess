package serve

import (
	"errors"
	"testing"
)

// A device whose config has no administrator keys has no SSH server, and says so.
func TestSSHChannelRefusedWithoutAdministratorKeys(t *testing.T) {
	if _, err := (&device{}).open("ssh", nil); !errors.Is(err, errNoSSH) {
		t.Fatalf("got %v", err)
	}
}
