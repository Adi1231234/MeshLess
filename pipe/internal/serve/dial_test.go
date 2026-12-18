package serve

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

func TestADeviceSignsInWithItsKey(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"id": "pc-1"})
	h.Put("pc-1", publicKey(t, cfg))
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-1" {
		t.Fatalf("connected as %q", got)
	}
}

// A config from before devices signed in only with their key may still have a token: it is
// ignored, and the file is left as it is.
func TestAnOldTokenInTheConfigIsIgnored(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"id": "pc-1", "token": "t"})
	h.Put("pc-1", publicKey(t, cfg))
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-1" {
		t.Fatalf("connected as %q", got)
	}
	if fileFields(t, cfg)["token"] != "t" {
		t.Fatal("the config file was changed")
	}
}
