package hubtest

import (
	"net/http"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/gorilla/websocket"
)

// device is GET /ws/device: it reads the device's messages until it leaves, and
// passes on its events.
func (h *Hub) device(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	if h.signedIn(r, id) == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()
	h.Connected <- id
	for {
		var m hub.Message
		if err := ws.ReadJSON(&m); err != nil {
			return
		}
		if m.Type == "event" {
			h.Events <- m
		}
	}
}

// enroll is GET /ws/enroll: a key that is a device's hears its id at once; any other waits for
// Approve or Reject.
func (h *Hub) enroll(w http.ResponseWriter, r *http.Request) {
	key := h.signedIn(r, "")
	if key == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
	if err != nil {
		return
	}
	if id := h.deviceOf(key); id != "" {
		answer(ws, hub.Message{From: "hub", Type: "approved", ID: id}, websocket.CloseNormalClosure)
		return
	}
	query := map[string]string{}
	for name := range r.URL.Query() {
		query[name] = r.URL.Query().Get(name)
	}
	h.mu.Lock()
	h.asking, h.askKey = ws, key
	h.mu.Unlock()
	_ = ws.WriteJSON(hub.Message{From: "hub", Type: "pending", Request: "r1"})
	h.Asked <- query
}

// Approve makes the PC that asks to join device id, and tells it.
func (h *Hub) Approve(id string) {
	h.mu.Lock()
	ws, key := h.asking, h.askKey
	h.devices[id] = key
	h.mu.Unlock()
	answer(ws, hub.Message{From: "hub", Type: "approved", ID: id}, websocket.CloseNormalClosure)
}

// Reject tells the PC that asks to join that it may not (as when its request expires, too).
func (h *Hub) Reject() {
	h.mu.Lock()
	ws := h.asking
	h.mu.Unlock()
	answer(ws, hub.Message{From: "hub", Type: "rejected"}, 4001)
}

func (h *Hub) deviceOf(key string) string {
	h.mu.Lock()
	defer h.mu.Unlock()
	for id, known := range h.devices {
		if known == key {
			return id
		}
	}
	return ""
}

func answer(ws *websocket.Conn, m hub.Message, code int) {
	_ = ws.WriteJSON(m)
	_ = ws.WriteMessage(websocket.CloseMessage, websocket.FormatCloseMessage(code, m.Type))
	_ = ws.Close()
}
