package forward

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

// fakeHub is the hub in this process: it names no ICE servers, checks no sign-in (a device's
// nonce is any), and passes each signaling message from a client to a device or back, stamped
// with its sender, or answers "unreachable", as worker/src/signal does. A message for which
// meddle (may be nil) returns false is lost; meddle may also change it, or hold up it and what
// its sender sends after it.
type fakeHub struct {
	meddle  func(*hub.Message) bool
	mu      sync.Mutex
	sockets map[string]*hubSocket // by tag: "device:<id>" or "client:<uuid>"
}

type hubSocket struct {
	mu sync.Mutex // one writer at a time
	ws *websocket.Conn
}

func newFakeHub(t *testing.T, meddle func(*hub.Message) bool) *httptest.Server {
	h := &fakeHub{meddle: meddle, sockets: map[string]*hubSocket{}}
	server := httptest.NewServer(http.HandlerFunc(h.serve))
	t.Cleanup(server.Close)
	return server
}

func (h *fakeHub) serve(w http.ResponseWriter, r *http.Request) {
	var tag string
	switch r.URL.Path {
	case "/api/ice":
		_, _ = w.Write([]byte("[]"))
		return
	case "/api/challenge":
		_, _ = w.Write([]byte(`{"nonce": "n"}`))
		return
	case "/ws/device":
		tag = "device:" + r.URL.Query().Get("id")
	case "/ws/client":
		tag = "client:" + uuid.NewString()
	default:
		http.NotFound(w, r)
		return
	}
	ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()
	h.mu.Lock()
	h.sockets[tag] = &hubSocket{ws: ws}
	h.mu.Unlock()
	defer func() { h.mu.Lock(); delete(h.sockets, tag); h.mu.Unlock() }()
	for {
		_, data, err := ws.ReadMessage()
		if err != nil {
			return
		}
		var m hub.Message
		if json.Unmarshal(data, &m) == nil && strings.HasPrefix(m.To, "client:") != strings.HasPrefix(tag, "client:") {
			m.From = tag
			if h.meddle == nil || h.meddle(&m) {
				h.pass(m)
			}
		}
	}
}

func (h *fakeHub) pass(m hub.Message) {
	h.mu.Lock()
	to := h.sockets[m.To]
	if to == nil {
		to, m = h.sockets[m.From], hub.Message{Type: "error", Error: "unreachable", To: m.To, Session: m.Session}
	}
	h.mu.Unlock()
	if to != nil {
		to.mu.Lock()
		_ = to.ws.WriteJSON(m)
		to.mu.Unlock()
	}
}
