package serve

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/signal"
)

func TestUninstallOnlyOnTheHubsWordAndOnlyOnce(t *testing.T) {
	started := 0
	saved := startUninstall
	startUninstall = func() error { started++; return nil }
	defer func() { startUninstall = saved }()
	d := &device{}
	d.uninstall(signal.Message{Type: "uninstall", From: "client:1234"})
	if started != 0 {
		t.Fatal("a client's message started the uninstall")
	}
	d.uninstall(signal.Message{Type: "uninstall", From: "hub"})
	d.uninstall(signal.Message{Type: "uninstall", From: "hub"}) // the hub says it again on a reconnect
	if started != 1 {
		t.Fatalf("started %d times", started)
	}
}
