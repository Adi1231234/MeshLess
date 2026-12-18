package hub

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// fakeHub accepts one socket with the token "secret", sends it count messages and then waits
// until the client leaves.
func fakeHub(t *testing.T, count int) *httptest.Server {
	t.Helper()
	hub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer secret" {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer ws.Close()
		_ = ws.WriteMessage(websocket.TextMessage, []byte("pong")) // noise, not a message
		for range count {
			if ws.WriteJSON(Message{Type: "candidate", Session: "s"}) != nil {
				return
			}
		}
		_, _, _ = ws.ReadMessage() // until the client closes
	}))
	t.Cleanup(hub.Close)
	return hub
}

func TestSocketDeliversTheHubsMessages(t *testing.T) {
	hub := fakeHub(t, 2)
	conn, err := Dial(context.Background(), hub.URL, "/ws/client", Bearer("secret"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if route := conn.Route(); !strings.HasPrefix(route, "127.0.0.1:") ||
		!strings.HasSuffix(route, " -> "+hub.Listener.Addr().String()) {
		t.Fatalf("route %q", route)
	}
	for range 2 {
		if m := <-conn.In(); m.Type != "candidate" || m.Session != "s" {
			t.Fatalf("got %+v", m)
		}
	}
}

func TestSocketRefusedWithoutTheToken(t *testing.T) {
	if _, err := Dial(context.Background(), fakeHub(t, 0).URL, "/ws/client", Bearer("wrong")); err == nil {
		t.Fatal("the hub refused, yet Dial succeeded")
	}
}

// A client that stops reading (forward, once its path is up) and closes the socket must not
// leave the reader stuck on a message nobody takes.
func TestCloseEndsInEvenWhenNobodyReads(t *testing.T) {
	conn, err := Dial(context.Background(), fakeHub(t, 200).URL, "/ws/client", Bearer("secret"))
	if err != nil {
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond) // the reader fills In and waits for room
	conn.Close()
	time.Sleep(100 * time.Millisecond) // and gives up on the message it holds
	for range len(conn.in) {
		<-conn.in
	}
	select {
	case _, open := <-conn.in:
		if open {
			t.Fatal("the reader was still waiting to hand over a message after Close")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("In was not closed after Close")
	}
}
