package serve

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
)

func TestUninstallOnlyOnTheHubsWordAndOnlyOnce(t *testing.T) {
	started := 0
	d := &device{startUninstall: func() error { started++; return nil }}
	d.uninstall(hub.Message{Type: "uninstall", From: "client:1234"})
	if started != 0 {
		t.Fatal("a client's message started the uninstall")
	}
	d.uninstall(hub.Message{Type: "uninstall", From: "hub"})
	d.uninstall(hub.Message{Type: "uninstall", From: "hub"}) // the hub says it again on a reconnect
	if started != 1 {
		t.Fatalf("started %d times", started)
	}
}
