package serve

import (
	"testing"
	"time"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

func TestAPCWithoutIDAsksToJoinAndIsLetIn(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{"admin_keys": []string{}})
	run(t, cfg)
	asked := wait(t, h.Asked)
	if asked["computer"] == "" || asked["v"] != "test" || asked["windows"] == "" {
		t.Fatalf("asked with %v", asked)
	}
	h.Approve("pc-1")
	if got := wait(t, h.Connected); got != "pc-1 by key" {
		t.Fatalf("connected as %q", got)
	}
	fields := fileFields(t, cfg)
	if fields["id"] != "pc-1" || fields["hub"] != h.URL || fields["admin_keys"] == nil {
		t.Fatalf("the config file is %v", fields)
	}
}

func TestARejectedPCDoesNotAskAgain(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{})
	run(t, cfg)
	wait(t, h.Asked)
	h.Reject()
	select {
	case <-h.Asked:
		t.Fatal("asked again after it was rejected")
	case <-time.After(1500 * time.Millisecond):
	}
	if _, has := fileFields(t, cfg)["id"]; has {
		t.Fatal("a rejected PC kept an id")
	}
}

// The hub let the PC in, but it stopped before it kept its id: it asks again with the same key,
// and the hub answers with its id at once.
func TestALetInPCThatLostItsIDGetsItAgain(t *testing.T) {
	h := hubtest.New(t)
	cfg := newConfig(t, h, map[string]any{})
	h.Put("pc-2", hubtest.Device{Key: publicKey(t, cfg)})
	run(t, cfg)
	if got := wait(t, h.Connected); got != "pc-2 by key" {
		t.Fatalf("connected as %q", got)
	}
	if id := fileFields(t, cfg)["id"]; id != "pc-2" {
		t.Fatalf("the config file has id %v", id)
	}
	select {
	case <-h.Asked:
		t.Fatal("waited for approval again")
	default:
	}
}
