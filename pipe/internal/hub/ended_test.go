package hub

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/websocket"
)

// A sign-in the hub refuses (401) means it admits this device no more.
func TestARefusedSignInIsRemoved(t *testing.T) {
	_, err := Dial(context.Background(), fakeHub(t, 0).URL, "/ws/device?id=pc-1", Bearer("wrong"))
	if !errors.Is(err, ErrRemoved) {
		t.Fatalf("got %v", err)
	}
}

// The hub's close codes say why a device's socket ended.
func TestSocketEndsWithTheHubsReason(t *testing.T) {
	for code, want := range map[int]error{closeReplaced: ErrReplaced, closeRemoved: ErrRemoved} {
		hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
			if err != nil {
				return
			}
			defer ws.Close()
			_ = ws.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(code, "bye"))
			_, _, _ = ws.ReadMessage()
		}))
		conn, err := Dial(context.Background(), hub.URL, "/ws/device?id=pc-1", Bearer("secret"))
		if err != nil {
			t.Fatal(err)
		}
		for range conn.In() {
		}
		if !errors.Is(conn.Err(), want) {
			t.Errorf("close %d: got %v, want %v", code, conn.Err(), want)
		}
		hub.Close()
	}
}
