// Package hubtest is a hub for tests: devices that sign in with a token or a key, nonces, PCs
// asking to join, and register-key, as docs/protocol.md has them (the real one: worker/src/enroll/).
package hubtest

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/gorilla/websocket"
)

// Device is what the hub keeps of a device: its token, or its key once it has one.
type Device struct{ Token, Key string }

// Hub is the test's hub.
type Hub struct {
	*httptest.Server
	mu      sync.Mutex
	devices map[string]Device
	nonces  map[string]bool // given out, not yet used
	asking  *websocket.Conn // the PC asking to join, if one is
	askKey  string
	// Connected hears "<id> by token" or "<id> by key" for each device socket the hub opens.
	Connected chan string
	// Asked hears each request to join: its query (computer, user, windows, v).
	Asked chan map[string]string
	// Registered hears each device id whose key the hub took.
	Registered chan string
	// Mute: the hub takes a key but closes the socket instead of answering, as when the pipe
	// stops between the two.
	Mute bool
}

// New starts a hub with no devices; it stops with the test.
func New(t *testing.T) *Hub {
	h := &Hub{devices: map[string]Device{}, nonces: map[string]bool{}, Connected: make(chan string, 16),
		Asked: make(chan map[string]string, 16), Registered: make(chan string, 16)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/challenge", h.challenge)
	mux.HandleFunc("GET /ws/device", h.device)
	mux.HandleFunc("GET /ws/enroll", h.enroll)
	mux.HandleFunc("POST /api/uninstalled", h.uninstalled)
	h.Server = httptest.NewServer(mux)
	t.Cleanup(h.Close)
	return h
}

// Put sets device id as the hub keeps it.
func (h *Hub) Put(id string, d Device) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.devices[id] = d
}

// Get is device id as the hub keeps it.
func (h *Hub) Get(id string) Device {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.devices[id]
}

// signedIn is how r signs in as device id ("" when asking to join): "token", or the key that
// signed it, or "" when it does not.
func (h *Hub) signedIn(r *http.Request, id string) (by, key string) {
	header := r.Header.Get("Authorization")
	h.mu.Lock()
	defer h.mu.Unlock()
	if token, ok := strings.CutPrefix(header, "Bearer "); ok {
		if d, known := h.devices[id]; known && d.Token != "" && d.Token == token {
			return "token", ""
		}
		return "", ""
	}
	parts := strings.Split(strings.TrimPrefix(header, "Ed25519 "), ".")
	if len(parts) != 3 || !h.nonces[parts[1]] {
		return "", ""
	}
	delete(h.nonces, parts[1])
	if !verify(parts[0], parts[2], "meshless-device-auth-v1", "http://"+r.Host, id, parts[1]) {
		return "", ""
	}
	if d, known := h.devices[id]; id != "" && (!known || d.Key != parts[0]) {
		return "", ""
	}
	return "key", parts[0]
}

func (h *Hub) challenge(w http.ResponseWriter, _ *http.Request) {
	nonce := base64.RawURLEncoding.EncodeToString([]byte(rand.Text()))
	h.mu.Lock()
	h.nonces[nonce] = true
	h.mu.Unlock()
	_ = json.NewEncoder(w).Encode(map[string]string{"nonce": nonce})
}

func (h *Hub) uninstalled(w http.ResponseWriter, r *http.Request) {
	if by, _ := h.signedIn(r, r.URL.Query().Get("id")); by == "" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
	}
}

// verify: signature is key's signature of lines joined by LF.
func verify(key, signature string, lines ...string) bool {
	public, err1 := base64.RawURLEncoding.DecodeString(key)
	signed, err2 := base64.RawURLEncoding.DecodeString(signature)
	return err1 == nil && err2 == nil && len(public) == ed25519.PublicKeySize &&
		ed25519.Verify(public, []byte(strings.Join(lines, "\n")), signed)
}
