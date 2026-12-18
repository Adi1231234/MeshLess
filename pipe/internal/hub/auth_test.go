package hub_test

import (
	"context"
	"crypto/ed25519"
	"errors"
	"net/http"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/Adi1231234/MeshLess/pipe/internal/hub/hubtest"
)

func newKey(t *testing.T) ed25519.PrivateKey {
	t.Helper()
	_, key, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func TestADeviceSignsInWithItsKey(t *testing.T) {
	h, key := hubtest.New(t), newKey(t)
	h.Put("pc-1", hubtest.Device{Key: hub.PublicKey(key)})
	auth := hub.Signed(h.URL, "pc-1", key)
	for range 2 { // a fresh nonce each time: the hub takes each one once
		conn, err := hub.Dial(context.Background(), h.URL, "/ws/device?id=pc-1", auth)
		if err != nil {
			t.Fatal(err)
		}
		conn.Close()
		if got := <-h.Connected; got != "pc-1 by key" {
			t.Fatalf("connected %q", got)
		}
	}
	if err := hub.Call(context.Background(), http.MethodPost, h.URL, "/api/uninstalled?id=pc-1", auth, nil); err != nil {
		t.Fatal(err)
	}
}

func TestAnotherKeyOrIdIsRefused(t *testing.T) {
	h, key := hubtest.New(t), newKey(t)
	h.Put("pc-1", hubtest.Device{Key: hub.PublicKey(key)})
	h.Put("pc-2", hubtest.Device{Token: "t"})
	for _, auth := range []hub.Auth{hub.Signed(h.URL, "pc-1", newKey(t)), hub.Signed(h.URL, "pc-2", key)} {
		_, err := hub.Dial(context.Background(), h.URL, "/ws/device?id=pc-1", auth)
		if !errors.Is(err, hub.ErrRemoved) {
			t.Errorf("got %v", err)
		}
	}
}

func TestRegisterKeyMovesADeviceToItsKey(t *testing.T) {
	h, key := hubtest.New(t), newKey(t)
	h.Put("pc-1", hubtest.Device{Token: "t"})
	conn, err := hub.Dial(context.Background(), h.URL+"/", "/ws/device?id=pc-1", hub.Bearer("t"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := conn.Send(hub.RegisterKey(h.URL+"/", "pc-1", key)); err != nil {
		t.Fatal(err)
	}
	if m := <-conn.In(); m.From != "hub" || m.Type != "key-registered" {
		t.Fatalf("got %+v", m)
	}
	if got := h.Get("pc-1"); got.Token != "" || got.Key != hub.PublicKey(key) {
		t.Fatalf("the hub keeps %+v", got)
	}
}

func TestNoChallengeNoSignIn(t *testing.T) {
	_, err := hub.Signed("http://127.0.0.1:1", "pc-1", newKey(t))(context.Background())
	if err == nil {
		t.Fatal("a header was made with no nonce from the hub")
	}
}
