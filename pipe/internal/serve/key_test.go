package serve

import (
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

func noToken(fields map[string]any) bool {
	_, has := fields["token"]
	return !has && fields["id"] != nil
}

// tokenDevice is device pc-1 signed in by token "t" on h, with a config file that says so.
func tokenDevice(t *testing.T, h *hubtest.Hub) Config {
	h.Put("pc-1", hubtest.Device{Token: "t"})
	return newConfig(t, h, map[string]any{"id": "pc-1", "token": "t", "admin_keys": []string{}})
}

func TestATokenDeviceMovesToItsKey(t *testing.T) {
	h := hubtest.New(t)
	cfg := tokenDevice(t, h)
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-1 by token" {
		t.Fatalf("connected as %q", got)
	}
	wait(t, h.Registered)
	if got := h.Get("pc-1"); got.Key != publicKey(t, cfg) || got.Token != "" {
		t.Fatalf("the hub keeps %+v", got)
	}
	eventually(t, cfg, noToken)
	if fields := fileFields(t, cfg); fields["admin_keys"] == nil || fields["hub"] != h.URL {
		t.Fatalf("the other fields went: %v", fields)
	}
}

func TestAKeyDeviceSignsInWithItsKey(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"id": "pc-1"})
	h.Put("pc-1", hubtest.Device{Key: publicKey(t, cfg)})
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-1 by key" {
		t.Fatalf("connected as %q", got)
	}
	select {
	case <-h.Registered:
		t.Fatal("a key device sent its key again")
	default:
	}
}

// The hub took the key but the pipe never heard: its token is refused from then on, so the pipe
// signs in with the key and drops the token.
func TestAMoveThatTheHubFinishedAloneEndsOnTheKey(t *testing.T) {
	h := hubtest.New(t)
	h.Mute = true
	cfg := tokenDevice(t, h)
	run(t, cfg)
	wait(t, h.Connected)
	wait(t, h.Registered)
	if got := wait(t, h.Connected); got != "pc-1 by key" {
		t.Fatalf("connected again as %q", got)
	}
	eventually(t, cfg, noToken)
}

// The pipe stopped before the hub took its key: the token still works, the key made then is the
// one it registers next time, and nothing is lost.
func TestAMoveCutBeforeTheHubTookTheKeyIsDoneAgain(t *testing.T) {
	h := hubtest.New(t)
	cfg := tokenDevice(t, h)
	key := publicKey(t, cfg) // made by the run that stopped
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-1 by token" {
		t.Fatalf("connected as %q", got)
	}
	wait(t, h.Registered)
	if got := h.Get("pc-1").Key; got != key {
		t.Fatal("registered another key than the one it had")
	}
	eventually(t, cfg, noToken)
}
