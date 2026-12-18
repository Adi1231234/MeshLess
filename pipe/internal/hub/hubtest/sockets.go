package hubtest

import (
	"net/http"

	"github.com/Adi1231234/MeshLess/pipe/internal/hub"
	"github.com/gorilla/websocket"
)

// device is GET /ws/device: it answers register-key and ignores anything else.
func (h *Hub) device(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Query().Get("id")
	by, _ := h.signedIn(r, id)
	if by == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	ws, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()
	h.Connected <- id + " by " + by
	for {
		var m hub.Message
		if ws.ReadJSON(&m) != nil {
			return
		}
		if m.To != "hub" || m.Type != "register-key" {
			continue
		}
		if !verify(m.Key, m.Signature, "meshless-device-register-v1", "http://"+r.Host, id, m.Key) {
			_ = ws.WriteJSON(hub.Message{Type: "error", Error: "bad message"})
			continue
		}
		h.Put(id, Device{Key: m.Key})
		h.Registered <- id
		if h.Mute {
			return
		}
		_ = ws.WriteJSON(hub.Message{From: "hub", Type: "key-registered"})
	}
}

// enroll is GET /ws/enroll: a key that is a device's hears its id at once; any other waits for
// Approve or Reject.
func (h *Hub) enroll(w http.ResponseWriter, r *http.Request) {
	by, key := h.signedIn(r, "")
	if by != "key" {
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
	h.devices[id] = Device{Key: key}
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
	for id, d := range h.devices {
		if d.Key == key {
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
